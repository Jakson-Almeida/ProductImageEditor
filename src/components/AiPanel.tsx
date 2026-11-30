import {
  ChevronDown,
  ImagePlus,
  LoaderCircle,
  PanelTopClose,
  PanelTopOpen,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { editImage, generateImage } from '../actions/ai.ts'
import { pickFiles } from '../lib/files.ts'
import { shortModelName } from '../lib/models.ts'
import { describeReferenceLimit, HISTORY_DRAG_TYPE, referenceSlots, type AiMode } from '../lib/references.ts'
import { notify, useEditor } from '../store/editor.ts'
import { loadModels, useModels } from '../store/models.ts'
import {
  addReferences,
  clearReferences,
  removeReference,
  useReferences,
  type ReferenceSource,
} from '../store/references.ts'
import { updateSettings, useSettings } from '../store/settings.ts'
import { ModelOptions } from './ModelOptions.tsx'

const MODES: Record<AiMode, string> = {
  generate: 'Sem imagem aberta: o prompt gera uma imagem nova.',
  edit: 'Sem seleção: a IA altera a imagem inteira.',
  region: 'A IA altera apenas a região selecionada.',
}

function acceptsDrop(transfer: DataTransfer): boolean {
  return transfer.types.includes('Files') || transfer.types.includes(HISTORY_DRAG_TYPE)
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`
}

export function AiPanel() {
  const [prompt, setPrompt] = useState('')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [dropping, setDropping] = useState(false)
  // dragenter/dragleave disparam também ao passar pelos elementos filhos.
  const dragDepth = useRef(0)

  const hasDoc = useEditor((state) => state.history.index >= 0)
  const hasSelection = useEditor((state) => state.selection !== null)
  const busy = useEditor((state) => state.busy !== null)
  const mode: AiMode = !hasDoc ? 'generate' : hasSelection ? 'region' : 'edit'

  const collapsed = useSettings((state) => state.aiPanelCollapsed)
  const modelId = useSettings((state) => (mode === 'generate' ? state.generateModel : state.editModel))
  const model = useModels((state) => state.models.find((item) => item.id === modelId))
  const status = useModels((state) => state.status)
  const loadError = useModels((state) => state.error)
  const keyConfigured = useModels((state) => state.keyConfigured)
  const references = useReferences((state) => state.items)
  const pending = useReferences((state) => state.pending)

  const modelName = model ? shortModelName(model) : modelId
  const slots = referenceSlots(model, mode)
  const excess = Math.max(0, references.length - slots.available)
  const full = references.length + pending >= slots.available
  const canRun = prompt.trim().length > 0 && !busy && excess === 0 && pending === 0

  const run = () => {
    if (!canRun) return
    void (mode === 'generate' ? generateImage(prompt, references) : editImage(prompt, references))
  }

  const add = async (sources: ReferenceSource[]) => {
    if (sources.length === 0) return
    const result = await addReferences(sources, slots.available)
    if (result.skipped > 0) {
      const left = result.skipped === 1 ? '1 imagem ficou de fora.' : `${result.skipped} imagens ficaram de fora.`
      notify(`${describeReferenceLimit(modelName, slots, mode)} ${left}`)
    }
    if (result.failed.length > 0) {
      notify(`Não foi possível usar como referência: ${result.failed.join(', ')}.`, 'error')
    }
  }

  const pick = async () => {
    const files = await pickFiles('image/*')
    await add(files.map((file) => ({ blob: file, name: file.name })))
  }

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
    // Word e Excel copiam o texto junto com uma imagem dele; nesse caso vale o texto.
    if (files.length === 0 || event.clipboardData.getData('text/plain').trim()) return
    event.preventDefault()
    void add(files.map((file) => ({ blob: file, name: file.name || 'Imagem colada' })))
  }

  const onDragEnter = (event: DragEvent) => {
    if (!acceptsDrop(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current++
    setDropping(true)
  }

  const onDragOver = (event: DragEvent) => {
    if (!acceptsDrop(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDropping(false)
  }

  const onDrop = (event: DragEvent) => {
    if (!acceptsDrop(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current = 0
    setDropping(false)
    const entryId = event.dataTransfer.getData(HISTORY_DRAG_TYPE)
    if (entryId) {
      const entry = useEditor.getState().history.entries.find((item) => item.id === entryId)
      if (entry) void add([{ blob: entry.blob, name: entry.label }])
      return
    }
    void add([...event.dataTransfer.files].map((file) => ({ blob: file, name: file.name })))
  }

  let hint: string
  if (slots.available === 0) hint = describeReferenceLimit(modelName, slots, mode)
  else if (references.length === 0) hint = 'Cole (Ctrl+V) ou arraste imagens de referência para o prompt.'
  else hint = `${references.length} de ${slots.available} referências. Cite-as no prompt como “referência 1”, “referência 2”…`

  return (
    <section
      className={`panel ai-panel${collapsed ? ' collapsed' : ''}${dropping ? ' dropping' : ''}`}
      aria-label="Edição com IA"
      onDragEnter={collapsed ? undefined : onDragEnter}
      onDragOver={collapsed ? undefined : onDragOver}
      onDragLeave={collapsed ? undefined : onDragLeave}
      onDrop={collapsed ? undefined : onDrop}
    >
      <header className="panel-header">
        <Sparkles size={16} className="panel-icon" />
        <h2>Edição com IA</h2>
        <button
          type="button"
          className="icon-btn"
          title={collapsed ? 'Expandir edição com IA' : 'Recolher edição com IA'}
          aria-label={collapsed ? 'Expandir edição com IA' : 'Recolher edição com IA'}
          aria-expanded={!collapsed}
          onClick={() => updateSettings({ aiPanelCollapsed: !collapsed })}
        >
          {collapsed ? <PanelTopOpen size={15} /> : <PanelTopClose size={15} />}
        </button>
      </header>

      {!collapsed ? (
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

        <div className="prompt-box">
          <textarea
            className="prompt"
            rows={4}
            aria-label="Prompt"
            placeholder={
              mode === 'generate' ? 'Descreva a imagem que você quer criar…' : 'Descreva o que alterar na imagem…'
            }
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            onPaste={onPaste}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                run()
              }
            }}
          />
          <ul className="ref-strip" aria-label="Imagens de referência">
            {references.map((item, index) => (
              <li
                key={item.id}
                className={`ref-item${index >= slots.available ? ' over' : ''}`}
                title={`Referência ${index + 1}: ${item.name} (${item.width} × ${item.height} px)`}
              >
                <img src={item.thumb} alt={`Referência ${index + 1}`} draggable={false} />
                <span className="ref-index num">{index + 1}</span>
                <button
                  type="button"
                  className="ref-remove"
                  aria-label={`Remover referência ${index + 1}`}
                  title="Remover"
                  onClick={() => removeReference(item.id)}
                >
                  <X size={12} />
                </button>
              </li>
            ))}
            {Array.from({ length: pending }, (_, index) => (
              <li key={`pending-${index}`} className="ref-item ref-pending" aria-label="Preparando imagem">
                <LoaderCircle size={16} className="spin" />
              </li>
            ))}
            <li>
              <button
                type="button"
                className="ref-add"
                disabled={full}
                aria-label="Adicionar imagens de referência"
                title={
                  full
                    ? describeReferenceLimit(modelName, slots, mode)
                    : 'Adicionar imagens de referência (também dá para colar ou arrastar)'
                }
                onClick={() => void pick()}
              >
                <ImagePlus size={16} />
              </button>
            </li>
          </ul>
        </div>

        {excess > 0 ? (
          <div className="notice notice-error" role="alert">
            <TriangleAlert size={15} />
            <span>
              {describeReferenceLimit(modelName, slots, mode)} Remova {plural(excess, 'referência', 'referências')}{' '}
              (marcadas em vermelho) ou troque de modelo.
            </span>
          </div>
        ) : (
          <p className="ref-hint faint">
            {hint}
            {references.length > 0 && (
              <>
                {' '}
                <button type="button" className="link" onClick={clearReferences}>
                  Remover todas
                </button>
              </>
            )}
          </p>
        )}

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
          {MODES[mode]} Modelo: <span className="muted">{modelName}</span>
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
      ) : null}
    </section>
  )
}
