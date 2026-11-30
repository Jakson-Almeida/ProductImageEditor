import { ChevronDown, LoaderCircle, SlidersHorizontal, Sparkles, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { editImage, generateImage } from '../actions/ai.ts'
import { shortModelName } from '../lib/models.ts'
import { useEditor } from '../store/editor.ts'
import { loadModels, useModels } from '../store/models.ts'
import { useSettings } from '../store/settings.ts'
import { ModelOptions } from './ModelOptions.tsx'

const MODES = {
  generate: 'Sem imagem aberta: o prompt gera uma imagem nova.',
  edit: 'Sem seleção: a IA altera a imagem inteira.',
  region: 'A IA altera apenas a região selecionada.',
}

export function AiPanel() {
  const [prompt, setPrompt] = useState('')
  const [optionsOpen, setOptionsOpen] = useState(false)

  const hasDoc = useEditor((state) => state.history.index >= 0)
  const hasSelection = useEditor((state) => state.selection !== null)
  const busy = useEditor((state) => state.busy !== null)
  const mode = !hasDoc ? 'generate' : hasSelection ? 'region' : 'edit'

  const modelId = useSettings((state) => (mode === 'generate' ? state.generateModel : state.editModel))
  const model = useModels((state) => state.models.find((item) => item.id === modelId))
  const status = useModels((state) => state.status)
  const loadError = useModels((state) => state.error)
  const keyConfigured = useModels((state) => state.keyConfigured)

  const canRun = prompt.trim().length > 0 && !busy

  const run = () => {
    if (!canRun) return
    void (mode === 'generate' ? generateImage(prompt) : editImage(prompt))
  }

  return (
    <section className="panel ai-panel" aria-label="Edição com IA">
      <header className="panel-header">
        <Sparkles size={16} className="panel-icon" />
        <h2>Edição com IA</h2>
      </header>

      <div className="panel-body">
        {status === 'error' && (
          <div className="notice notice-error">
            <TriangleAlert size={15} />
            <span>
              {loadError}{' '}
              <button type="button" className="link" onClick={() => void loadModels()}>
                Tentar de novo
              </button>
            </span>
          </div>
        )}
        {keyConfigured === false && (
          <div className="notice notice-error">
            <TriangleAlert size={15} />
            <span>
              Chave da OpenRouter não configurada. Defina <code>OPEN_ROUTER_API_KEY</code> no arquivo{' '}
              <code>.env</code> e reinicie o servidor.
            </span>
          </div>
        )}

        <textarea
          className="textarea prompt"
          rows={4}
          aria-label="Prompt"
          placeholder={
            mode === 'generate' ? 'Descreva a imagem que você quer criar…' : 'Descreva o que alterar na imagem…'
          }
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              run()
            }
          }}
        />

        <div className="ai-actions">
          <button
            type="button"
            className={`btn btn-lg ai-options-btn${optionsOpen ? ' active' : ''}`}
            title="Modelo e opções"
            aria-label="Modelo e opções"
            aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen(!optionsOpen)}
          >
            <SlidersHorizontal size={16} />
            <ChevronDown size={14} className={optionsOpen ? 'flipped' : ''} />
          </button>
          <button
            type="button"
            className="btn btn-primary btn-lg ai-generate"
            title="Gerar (Ctrl+Enter)"
            disabled={!canRun}
            onClick={run}
          >
            {busy ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
            {busy ? 'Gerando…' : 'Gerar'}
          </button>
        </div>

        <p className="ai-mode faint">
          {MODES[mode]} Modelo: <span className="muted">{model ? shortModelName(model) : modelId}</span>
        </p>

        {optionsOpen && (
          <div className="ai-options">
            <ModelOptions
              purpose={mode === 'generate' ? 'generate' : 'edit'}
              showAspect={mode === 'generate'}
              showFeather={mode !== 'generate'}
              showManage
            />
          </div>
        )}
      </div>
    </section>
  )
}
