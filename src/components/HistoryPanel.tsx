import { History } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { jumpTo } from '../actions/document.ts'
import { formatUsd, shortModelName } from '../lib/models.ts'
import { HISTORY_DRAG_TYPE } from '../lib/references.ts'
import { useEditor } from '../store/editor.ts'
import { HISTORY_LIMIT } from '../store/history.ts'
import { useModels } from '../store/models.ts'
import type { HistoryEntry } from '../types/editor.ts'

const KIND_LABELS: Record<HistoryEntry['kind'], string> = {
  open: 'Imagem aberta',
  generate: 'Gerada por IA',
  edit: 'Edição por IA',
  region: 'Edição de região',
  rembg: 'Fundo removido',
  upscale: 'Imagem ampliada',
  layer: 'Camadas',
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

/** Lista dos estados da imagem. Clicar em um deles volta (ou avança) até aquele ponto. */
export function HistoryPanel() {
  const entries = useEditor((state) => state.history.entries)
  const index = useEditor((state) => state.history.index)
  const models = useModels((state) => state.models)
  const currentRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' })
  }, [index, entries.length])

  const describe = (entry: HistoryEntry): string => {
    const parts = [KIND_LABELS[entry.kind]]
    if (entry.model) {
      const model = models.find((item) => item.id === entry.model)
      parts.push(model ? shortModelName(model) : entry.model)
    }
    if (typeof entry.cost === 'number') parts.push(formatUsd(entry.cost))
    parts.push(formatTime(entry.createdAt))
    return parts.join(' · ')
  }

  return (
    <section className="panel history-panel" aria-label="Histórico">
      <header className="panel-header">
        <History size={16} className="panel-icon" />
        <h2>Histórico</h2>
        {entries.length > 0 && (
          <span className="faint num" title={`O histórico guarda até ${HISTORY_LIMIT} estados`}>
            {index + 1}/{entries.length}
          </span>
        )}
      </header>

      {entries.length === 0 ? (
        <p className="history-empty faint">
          Cada imagem aberta, gerada ou editada aparece aqui. Use Ctrl+Z e Ctrl+Y para navegar.
        </p>
      ) : (
        <ol className="history-list">
          {entries.map((entry, position) => (
            <li key={entry.id}>
              <button
                type="button"
                ref={position === index ? currentRef : undefined}
                className={`history-item${position === index ? ' current' : ''}${position > index ? ' undone' : ''}`}
                aria-current={position === index ? 'step' : undefined}
                title={`${entry.prompt ? `${entry.label}\n\n${entry.prompt}` : entry.label}\n\nArraste até o prompt para usar como referência.`}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(HISTORY_DRAG_TYPE, entry.id)
                  event.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => jumpTo(position)}
              >
                <img className="history-thumb" src={entry.thumb} alt="" draggable={false} />
                <span className="history-text">
                  <span className="history-label">{entry.label}</span>
                  <span className="history-meta faint">{describe(entry)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
