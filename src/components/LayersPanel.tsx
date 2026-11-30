import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  LockOpen,
  Merge,
  Trash2,
} from 'lucide-react'
import { useEffect, useState, type DragEvent } from 'react'
import {
  deleteLayer,
  duplicateBaseLayer,
  duplicateLayer,
  flattenLayers,
  renameLayer,
  reorderLayerByIndex,
  selectLayer,
  setLayerOpacity,
  shiftLayerOrder,
  toggleBaseVisible,
  toggleLayerLocked,
  toggleLayerVisible,
} from '../actions/layers.ts'
import { selectCurrentEntry, useEditor } from '../store/editor.ts'
import type { Layer } from '../types/editor.ts'

const LAYER_DRAG_TYPE = 'application/x-ai-studio-layer-index'

function LayerThumb({ layer }: { layer: Layer }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const next = URL.createObjectURL(layer.blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [layer.blob, layer.id])
  return (
    <span className="layer-thumb" aria-hidden>
      {url ? <img src={url} alt="" draggable={false} /> : null}
    </span>
  )
}

function OpacityControl({ layer }: { layer: Layer }) {
  const [draft, setDraft] = useState(Math.round((layer.opacity ?? 1) * 100))
  useEffect(() => {
    setDraft(Math.round((layer.opacity ?? 1) * 100))
  }, [layer.opacity, layer.id])

  return (
    <div className="layer-opacity">
      <label htmlFor="layer-opacity">
        Opacidade
        <span className="faint num">{draft}%</span>
      </label>
      <input
        id="layer-opacity"
        type="range"
        min={0}
        max={100}
        step={1}
        value={draft}
        disabled={layer.locked}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={() => void setLayerOpacity(layer.id, draft / 100)}
        onKeyUp={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') {
            void setLayerOpacity(layer.id, draft / 100)
          }
        }}
      />
    </div>
  )
}

function LayerName({ layer }: { layer: Layer }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(layer.name)

  useEffect(() => {
    if (!editing) setDraft(layer.name)
  }, [layer.name, editing])

  if (!editing) {
    return (
      <span
        className="layer-label"
        title="Duplo clique para renomear"
        onDoubleClick={(event) => {
          event.stopPropagation()
          setDraft(layer.name)
          setEditing(true)
        }}
      >
        {layer.name}
      </span>
    )
  }

  return (
    <input
      className="layer-rename"
      value={draft}
      autoFocus
      aria-label={`Nome da camada ${layer.name}`}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        setEditing(false)
        void renameLayer(layer.id, draft)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          setDraft(layer.name)
          setEditing(false)
        }
      }}
    />
  )
}

/** Lista a imagem principal e as camadas sobrepostas do estado atual. */
export function LayersPanel() {
  const entry = useEditor(selectCurrentEntry)
  const activeLayerId = useEditor((state) => state.activeLayerId)
  const [dragFromUi, setDragFromUi] = useState<number | null>(null)

  if (!entry) return null
  const layers = entry.layers ?? []
  const active = activeLayerId ? layers.find((layer) => layer.id === activeLayerId) : undefined
  // UI: topo da pilha primeiro.
  const stackTopFirst = [...layers].reverse()

  const onDropReorder = (uiToIndex: number) => {
    if (dragFromUi === null || dragFromUi === uiToIndex) {
      setDragFromUi(null)
      return
    }
    const fromArray = layers.length - 1 - dragFromUi
    const toArray = layers.length - 1 - uiToIndex
    setDragFromUi(null)
    void reorderLayerByIndex(fromArray, toArray)
  }

  return (
    <section className="panel layers-panel" aria-label="Camadas">
      <header className="panel-header">
        <Layers size={16} className="panel-icon" />
        <h2>Camadas</h2>
        {layers.length > 0 && <span className="faint num">{layers.length}</span>}
        {layers.length > 0 && (
          <button
            type="button"
            className="icon-btn"
            title="Mesclar camadas visíveis na imagem principal"
            aria-label="Mesclar camadas"
            onClick={() => void flattenLayers()}
          >
            <Merge size={15} />
          </button>
        )}
      </header>

      <ul className="layers-list">
        {stackTopFirst.map((layer, uiIndex) => {
          const selected = activeLayerId === layer.id
          const arrayIndex = layers.length - 1 - uiIndex
          return (
            <li
              key={layer.id}
              className={dragFromUi === uiIndex ? 'dragging' : ''}
              draggable
              onDragStart={(event: DragEvent) => {
                setDragFromUi(uiIndex)
                event.dataTransfer.setData(LAYER_DRAG_TYPE, String(arrayIndex))
                event.dataTransfer.effectAllowed = 'move'
              }}
              onDragEnd={() => setDragFromUi(null)}
              onDragOver={(event) => {
                if (![...event.dataTransfer.types].includes(LAYER_DRAG_TYPE)) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
              }}
              onDrop={(event) => {
                if (![...event.dataTransfer.types].includes(LAYER_DRAG_TYPE)) return
                event.preventDefault()
                onDropReorder(uiIndex)
              }}
            >
              <button
                type="button"
                className={`layer-item${selected ? ' current' : ''}${layer.visible ? '' : ' hidden-layer'}${layer.locked ? ' locked-layer' : ''}`}
                aria-current={selected ? 'true' : undefined}
                onClick={() => selectLayer(layer.id)}
              >
                <LayerThumb layer={layer} />
                <span className="layer-text">
                  <LayerName layer={layer} />
                  <span className="layer-meta faint num">
                    {layer.width}×{layer.height}
                    {layer.opacity < 0.999 ? ` · ${Math.round(layer.opacity * 100)}%` : ''}
                  </span>
                </span>
              </button>
              <div className="layer-actions">
                <button
                  type="button"
                  className="icon-btn layer-action"
                  title="Trazer para frente"
                  aria-label={`Trazer ${layer.name} para frente`}
                  disabled={arrayIndex >= layers.length - 1}
                  onClick={() => void shiftLayerOrder(layer.id, 'up')}
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn layer-action"
                  title="Enviar para trás"
                  aria-label={`Enviar ${layer.name} para trás`}
                  disabled={arrayIndex <= 0}
                  onClick={() => void shiftLayerOrder(layer.id, 'down')}
                >
                  <ChevronDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn layer-action"
                  title={layer.locked ? 'Desbloquear' : 'Bloquear'}
                  aria-label={layer.locked ? `Desbloquear ${layer.name}` : `Bloquear ${layer.name}`}
                  onClick={() => void toggleLayerLocked(layer.id)}
                >
                  {layer.locked ? <Lock size={14} /> : <LockOpen size={14} />}
                </button>
                <button
                  type="button"
                  className="icon-btn layer-action"
                  title={layer.visible ? 'Ocultar' : 'Mostrar'}
                  aria-label={layer.visible ? `Ocultar ${layer.name}` : `Mostrar ${layer.name}`}
                  onClick={() => void toggleLayerVisible(layer.id)}
                >
                  {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
                <button
                  type="button"
                  className="icon-btn layer-action"
                  title="Duplicar camada"
                  aria-label={`Duplicar ${layer.name}`}
                  onClick={() => void duplicateLayer(layer.id)}
                >
                  <Copy size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn layer-action"
                  title="Excluir camada"
                  aria-label={`Excluir ${layer.name}`}
                  disabled={layer.locked}
                  onClick={() => void deleteLayer(layer.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          )
        })}
        <li>
          <button
            type="button"
            className={`layer-item layer-base${activeLayerId === null ? ' current' : ''}${entry.baseVisible === false ? ' hidden-layer' : ''}`}
            aria-current={activeLayerId === null ? 'true' : undefined}
            onClick={() => selectLayer(null)}
          >
            <LayerThumb
              layer={{
                id: entry.id,
                name: 'Imagem principal',
                blob: entry.blob,
                width: entry.width,
                height: entry.height,
                x: 0,
                y: 0,
                visible: entry.baseVisible !== false,
                opacity: 1,
                locked: true,
              }}
            />
            <span className="layer-text">
              <span className="layer-label">Imagem principal</span>
              <span className="layer-meta faint num">
                {entry.width}×{entry.height}
              </span>
            </span>
          </button>
          <div className="layer-actions">
            <button
              type="button"
              className="icon-btn layer-action"
              title={entry.baseVisible === false ? 'Mostrar' : 'Ocultar'}
              aria-label={entry.baseVisible === false ? 'Mostrar imagem principal' : 'Ocultar imagem principal'}
              onClick={() => void toggleBaseVisible()}
            >
              {entry.baseVisible === false ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
            <button
              type="button"
              className="icon-btn layer-action"
              title="Duplicar como camada"
              aria-label="Duplicar imagem principal"
              onClick={() => void duplicateBaseLayer()}
            >
              <Copy size={14} />
            </button>
            <button
              type="button"
              className="icon-btn layer-action"
              title="A imagem principal não pode ser excluída"
              aria-label="Excluir imagem principal (indisponível)"
              disabled
            >
              <Trash2 size={14} />
            </button>
          </div>
        </li>
      </ul>

      {active && (
        <OpacityControl key={active.id} layer={active} />
      )}

      {layers.length > 0 && (
        <p className="layers-hint faint">
          Arraste na lista para reordenar. Com a Mão, mova a camada ativa no canvas (setas: 1 px, Shift: 10 px).
        </p>
      )}
    </section>
  )
}
