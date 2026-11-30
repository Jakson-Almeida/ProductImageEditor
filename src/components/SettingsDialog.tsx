import { ChevronDown, ChevronRight, LoaderCircle, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { describeApiError, fetchKeyInfo } from '../lib/apiClient.ts'
import { modelChoices } from '../lib/modelOptions.ts'
import {
  canEdit,
  canGenerate,
  describePricingLine,
  enumValues,
  formatUsd,
  providerOf,
  referenceRange,
  shortModelName,
  summarizePricing,
} from '../lib/models.ts'
import { closeDialog, useEditor, type SettingsTab } from '../store/editor.ts'
import { loadEndpoints, loadModels, useModels } from '../store/models.ts'
import { resetSettings, setModelEnabled, updateSettings, useSettings } from '../store/settings.ts'
import {
  clearUsage,
  sumUsage,
  sumUsageToday,
  usageByModel,
  useUsage,
  type UsageOperation,
} from '../store/usage.ts'
import type { ImageModel, KeyInfo } from '../types/openrouter.ts'
import { Dialog } from './Dialog.tsx'

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: 'models', label: 'Modelos' },
  { id: 'usage', label: 'Uso e custos' },
]

const OPERATION_LABELS: Record<UsageOperation, string> = {
  generate: 'Gerar',
  edit: 'Editar imagem',
  region: 'Editar região',
  rembg: 'Remover fundo',
  upscale: 'Ampliar',
}

const RECENT_LIMIT = 50

export function SettingsDialog() {
  const tab = useEditor((state) => state.settingsTab)
  return (
    <Dialog title="Configurações" onClose={closeDialog} width={760}>
      <div className="tabs" role="tablist">
        {TABS.map((item) => (
          <button
            type="button"
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            className={`tab${tab === item.id ? ' active' : ''}`}
            onClick={() => useEditor.setState({ settingsTab: item.id })}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'models' ? <ModelsTab /> : <UsageTab />}
    </Dialog>
  )
}

/* Modelos */

/** As descrições da OpenRouter trazem links em Markdown; aqui fica só o texto. */
function plainText(markdown: string): string {
  return markdown.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
}

function capabilityBadges(model: ImageModel): string[] {
  const badges: string[] = []
  const references = referenceRange(model)
  if (canGenerate(model)) badges.push('Gera do zero')
  if (canEdit(model)) badges.push(references.max > 1 ? `Edita (até ${references.max} referências)` : 'Edita')
  const resolutions = enumValues(model, 'resolution')
  if (resolutions.length > 0) badges.push(resolutions.join(' · '))
  if (enumValues(model, 'background').includes('transparent')) badges.push('Fundo transparente')
  return badges
}

function KeyStatus() {
  const status = useModels((state) => state.status)
  const keyConfigured = useModels((state) => state.keyConfigured)
  const error = useModels((state) => state.error)

  let tone = 'pending'
  let text = 'Verificando o servidor local…'
  if (status === 'error') {
    tone = 'bad'
    text = error ?? 'Servidor local indisponível.'
  } else if (keyConfigured === true) {
    tone = 'good'
    text = 'Chave da OpenRouter configurada no servidor local.'
  } else if (keyConfigured === false) {
    tone = 'bad'
    text = 'Chave ausente: defina OPEN_ROUTER_API_KEY no arquivo .env e reinicie o servidor.'
  }
  return (
    <p className="key-status">
      <span className={`dot dot-${tone}`} />
      {text}
    </p>
  )
}

function ModelsTab() {
  const models = useModels((state) => state.models)
  const status = useModels((state) => state.status)
  const endpoints = useModels((state) => state.endpoints)
  const settings = useSettings()
  const [query, setQuery] = useState('')
  const [onlyEnabled, setOnlyEnabled] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const enabled = useMemo(() => new Set(settings.enabledModels), [settings.enabledModels])

  // Os preços dos modelos habilitados são consultados ao abrir; os demais, ao expandir.
  useEffect(() => {
    for (const id of settings.enabledModels) void loadEndpoints(id)
  }, [settings.enabledModels])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return models
      .filter((model) => {
        if (onlyEnabled && !enabled.has(model.id)) return false
        return !needle || model.id.toLowerCase().includes(needle) || model.name.toLowerCase().includes(needle)
      })
      .sort(
        (a, b) =>
          Number(enabled.has(b.id)) - Number(enabled.has(a.id)) || (b.created ?? 0) - (a.created ?? 0),
      )
  }, [models, query, onlyEnabled, enabled])

  // Modelos habilitados que saíram do catálogo da OpenRouter.
  const missing = status === 'ready' ? settings.enabledModels.filter((id) => !models.some((m) => m.id === id)) : []

  const toggle = (model: ImageModel, on: boolean) => {
    setModelEnabled(model.id, on)
    if (on) return
    // Se o modelo desligado era um padrão, passa o padrão para outro modelo habilitado.
    // Candidatos na ordem em que o usuário os habilitou.
    const candidates = settings.enabledModels
      .filter((id) => id !== model.id)
      .flatMap((id) => models.find((item) => item.id === id) ?? [])
    const nextGenerate = candidates.find(canGenerate)?.id
    const nextEdit = candidates.find(canEdit)?.id
    if (settings.generateModel === model.id && nextGenerate) updateSettings({ generateModel: nextGenerate })
    if (settings.editModel === model.id && nextEdit) updateSettings({ editModel: nextEdit })
  }

  const toggleExpanded = (id: string) => {
    setExpanded(expanded === id ? null : id)
    void loadEndpoints(id)
  }

  return (
    <div className="settings-tab">
      <KeyStatus />

      <div className="settings-defaults">
        <label className="field">
          <span className="field-label">Modelo padrão para gerar do zero</span>
          <select
            className="select"
            value={settings.generateModel}
            onChange={(event) => updateSettings({ generateModel: event.target.value })}
          >
            {modelChoices(models, settings.enabledModels, 'generate', settings.generateModel).map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Modelo padrão para editar</span>
          <select
            className="select"
            value={settings.editModel}
            onChange={(event) => updateSettings({ editModel: event.target.value })}
          >
            {modelChoices(models, settings.enabledModels, 'edit', settings.editModel).map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="settings-toolbar">
        <label className="search">
          <Search size={14} />
          <input
            className="input"
            type="search"
            placeholder="Buscar modelo…"
            aria-label="Buscar modelo"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={onlyEnabled} onChange={(event) => setOnlyEnabled(event.target.checked)} />
          Só os habilitados
        </label>
        <button
          type="button"
          className="btn"
          disabled={status === 'loading'}
          title="Buscar a lista atual de modelos na OpenRouter"
          onClick={() => void loadModels(true)}
        >
          {status === 'loading' ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
          Atualizar
        </button>
      </div>

      <p className="faint settings-hint">
        Marque os modelos que devem aparecer nos seletores do editor. {settings.enabledModels.length} habilitados de{' '}
        {models.length} disponíveis na OpenRouter.
      </p>

      {missing.length > 0 && (
        <p className="notice notice-error">
          <span>
            Estes modelos habilitados não estão mais no catálogo da OpenRouter: {missing.join(', ')}.{' '}
            <button
              type="button"
              className="link"
              onClick={() => updateSettings({ enabledModels: settings.enabledModels.filter((id) => !missing.includes(id)) })}
            >
              Remover da lista
            </button>
          </span>
        </p>
      )}

      <ul className="model-list">
        {visible.map((model) => {
          const info = endpoints[model.id]
          const open = expanded === model.id
          return (
            <li key={model.id} className={`model-row${enabled.has(model.id) ? ' enabled' : ''}`}>
              <div className="model-row-main">
                <input
                  type="checkbox"
                  aria-label={`Habilitar ${model.name}`}
                  checked={enabled.has(model.id)}
                  onChange={(event) => toggle(model, event.target.checked)}
                />
                <button type="button" className="model-row-title" aria-expanded={open} onClick={() => toggleExpanded(model.id)}>
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span className="model-name">{shortModelName(model)}</span>
                  <span className="model-provider faint">{providerOf(model.id)}</span>
                </button>
                <span className="model-price-short muted num">
                  {Array.isArray(info) ? summarizePricing(info) : info === 'loading' ? 'Consultando…' : ''}
                </span>
              </div>
              <div className="badges">
                {capabilityBadges(model).map((badge) => (
                  <span className="badge" key={badge}>
                    {badge}
                  </span>
                ))}
              </div>
              {open && (
                <div className="model-details">
                  <p className="mono faint">{model.id}</p>
                  {model.description && <p className="muted">{plainText(model.description)}</p>}
                  {info === 'loading' && <p className="faint">Consultando preços…</p>}
                  {info === 'error' && <p className="faint">Não foi possível consultar os preços.</p>}
                  {Array.isArray(info) &&
                    info.map((endpoint) => (
                      <div key={endpoint.provider_slug}>
                        <p className="model-endpoint">Provedor: {endpoint.provider_name}</p>
                        <ul className="pricing-lines">
                          {(endpoint.pricing ?? []).map((line, position) => (
                            <li key={position}>{describePricingLine(line)}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                </div>
              )}
            </li>
          )
        })}
        {visible.length === 0 && (
          <li className="faint model-empty">
            {status === 'loading'
              ? 'Carregando modelos…'
              : models.length === 0
                ? 'Não foi possível carregar a lista de modelos.'
                : 'Nenhum modelo encontrado.'}
          </li>
        )}
      </ul>

      <div className="settings-footer">
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (window.confirm('Restaurar os modelos e as opções padrão?')) resetSettings()
          }}
        >
          Restaurar padrões
        </button>
      </div>
    </div>
  )
}

/* Uso e custos */

function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatTokens(value: number): string {
  return value.toLocaleString('pt-BR')
}

function formatPredictTime(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '—'
  return `${seconds.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} s`
}

function formatUsageDetail(record: {
  provider: string
  promptTokens: number
  completionTokens: number
  predictTime: number | null
}): string {
  if (record.provider === 'replicate') return formatPredictTime(record.predictTime)
  return `${formatTokens(record.promptTokens)} + ${formatTokens(record.completionTokens)}`
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value num">{value}</span>
      {hint && <span className="stat-hint faint">{hint}</span>}
    </div>
  )
}

function UsageTab() {
  const records = useUsage((state) => state.records)
  const models = useModels((state) => state.models)
  const [account, setAccount] = useState<KeyInfo | null>(null)
  const [accountError, setAccountError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const refreshAccount = async () => {
    setLoading(true)
    try {
      setAccount(await fetchKeyInfo())
      setAccountError(null)
    } catch (error) {
      setAccountError(describeApiError(error))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    fetchKeyInfo()
      .then((info) => {
        if (!cancelled) setAccount(info)
      })
      .catch((error: unknown) => {
        if (!cancelled) setAccountError(describeApiError(error))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const totals = useMemo(() => sumUsage(records), [records])
  const today = useMemo(() => sumUsageToday(records), [records])
  const perModel = useMemo(() => usageByModel(records), [records])
  const recent = useMemo(() => records.slice(-RECENT_LIMIT).reverse(), [records])
  const nameOf = (id: string) => {
    const model = models.find((item) => item.id === id)
    return model ? shortModelName(model) : id
  }
  const money = (value: number | null | undefined) => (typeof value === 'number' ? formatUsd(value) : '—')

  return (
    <div className="settings-tab">
      <section>
        <div className="section-title">
          <h3>Conta na OpenRouter</h3>
          <button type="button" className="btn" disabled={loading} onClick={() => void refreshAccount()}>
            {loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
            Atualizar
          </button>
        </div>
        {accountError ? (
          <p className="notice notice-error">
            <span>{accountError}</span>
          </p>
        ) : (
          <div className="stats">
            <Stat label="Hoje (chave)" value={money(account?.usage_daily)} hint="toda a chave OpenRouter" />
            <Stat label="Este mês" value={money(account?.usage_monthly)} />
            <Stat label="Total da chave" value={money(account?.usage)} />
            <Stat
              label="Limite restante"
              value={account && account.limit == null ? 'Sem limite' : money(account?.limit_remaining)}
              hint={typeof account?.limit === 'number' ? `de ${formatUsd(account.limit)}` : undefined}
            />
          </div>
        )}
        <p className="faint settings-hint">
          Fatura oficial da OpenRouter para a chave em uso — inclui outros apps e sites que usem a mesma chave, não só
          este editor. Pode atrasar um pouco em relação à última geração.
        </p>
      </section>

      <section>
        <div className="section-title">
          <h3>Conta na Replicate</h3>
        </div>
        <p className="faint settings-hint">
          A API da Replicate não expõe saldo nem fatura em dólares — só o tempo de execução (
          <code>predict_time</code>). O custo local abaixo é estimado com as tarifas públicas de hardware (
          <a href="https://replicate.com/pricing" target="_blank" rel="noreferrer">
            replicate.com/pricing
          </a>
          ). Para o saldo real da conta, veja{' '}
          <a href="https://replicate.com/account/billing" target="_blank" rel="noreferrer">
            Billing
          </a>
          .
        </p>
      </section>

      <section>
        <div className="section-title">
          <h3>Gerações neste navegador</h3>
          <button
            type="button"
            className="btn btn-danger"
            disabled={records.length === 0}
            onClick={() => {
              if (
                window.confirm(
                  'Apagar o registro local de gerações? Os gastos na OpenRouter e na Replicate não mudam.',
                )
              ) {
                clearUsage()
              }
            }}
          >
            <Trash2 size={14} />
            Limpar registro
          </button>
        </div>
        <div className="stats">
          <Stat
            label="Hoje (neste editor)"
            value={formatUsd(today.cost)}
            hint="é o valor da barra de menus"
          />
          <Stat
            label="Total do registro"
            value={formatUsd(totals.cost)}
            hint={totals.unknownCost > 0 ? `${totals.unknownCost} sem custo informado` : 'todos os dias guardados'}
          />
          <Stat label="Requisições" value={formatTokens(totals.requests)} />
          <Stat label="Tokens (OpenRouter)" value={formatTokens(totals.totalTokens)} />
          <Stat
            label="OpenRouter (registro)"
            value={formatUsd(totals.openRouterCost)}
            hint="custo informado pela API"
          />
          <Stat
            label="Replicate (registro)"
            value={formatUsd(totals.replicateCost)}
            hint="estimativa por tempo × hardware"
          />
        </div>
        <p className="faint settings-hint">
          O valor da barra de menus é o gasto de <strong>hoje neste navegador</strong> (OpenRouter + Replicate
          estimado). Para a fatura completa da chave OpenRouter, use a seção acima.
        </p>

        {records.length === 0 ? (
          <p className="faint settings-hint">Nenhuma geração registrada ainda.</p>
        ) : (
          <>
            <h4>Por modelo</h4>
            <table className="table">
              <thead>
                <tr>
                  <th>Modelo</th>
                  <th className="right">Requisições</th>
                  <th className="right">Tokens</th>
                  <th className="right">Custo</th>
                </tr>
              </thead>
              <tbody>
                {perModel.map((row) => (
                  <tr key={row.model}>
                    <td title={row.model}>{nameOf(row.model)}</td>
                    <td className="right num">{formatTokens(row.requests)}</td>
                    <td className="right num">{formatTokens(row.totalTokens)}</td>
                    <td className="right num">{formatUsd(row.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h4>Últimas gerações</h4>
            <table className="table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Modelo</th>
                  <th>Operação</th>
                  <th className="right">Tokens / tempo</th>
                  <th className="right">Custo</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((record) => (
                  <tr key={record.id}>
                    <td className="num">{formatDateTime(record.at)}</td>
                    <td title={record.model}>{nameOf(record.model)}</td>
                    <td>{OPERATION_LABELS[record.operation] ?? record.operation}</td>
                    <td className="right num">{formatUsageDetail(record)}</td>
                    <td className="right num">
                      {money(record.cost)}
                      {record.costEstimated && record.cost != null ? ' ≈' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {records.length > RECENT_LIMIT && (
              <p className="faint settings-hint">
                Mostrando as {RECENT_LIMIT} mais recentes de {records.length}.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  )
}
