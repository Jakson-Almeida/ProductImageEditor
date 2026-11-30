import { Eye, EyeOff, Layers, Trash2 } from 'lucide-react'
import { deleteLayer, selectLayer, toggleLayerVisible } from '../actions/layers.ts'
import { selectCurrentEntry, useEditor } from '../store/editor.ts'

/** Lista a imagem principal e as camadas sobrepostas do estado atual. */
export function LayersPanel() {
  const entry = useEditor(selectCurrentEntry)
  const activeLayerId = useEditor((state) => state.activeLayerId)

  if (!entry) return null
  const layers = entry.layers ?? []

  return (
    <section className="panel layers-panel" aria-label="Camadas">
      <header className="panel-header">
        <Layers size={16} className="panel-icon" />
        <h2>Camadas</h2>
        {layers.length > 0 && <span className="faint num">{layers.length}</span>}
      </header>

      <ul className="layers-list">
        {[...layers].reverse().map((layer) => {
          const active = activeLayerId === layer.id
          return (
            <li key={layer.id}>
              <button
                type="button"
                className={`layer-item${active ? ' current' : ''}${layer.visible ? '' : ' hidden-layer'}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => selectLayer(layer.id)}
              >
                <span className="layer-label">{layer.name}</span>
                <span className="layer-meta faint num">
                  {layer.width}×{layer.height}
                </span>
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
                title="Excluir camada"
                aria-label={`Excluir ${layer.name}`}
                onClick={() => void deleteLayer(layer.id)}
              >
                <Trash2 size={14} />
              </button>
            </li>
          )
        })}
        <li>
          <button
            type="button"
            className={`layer-item layer-base${activeLayerId === null ? ' current' : ''}`}
            aria-current={activeLayerId === null ? 'true' : undefined}
            onClick={() => selectLayer(null)}
          >
            <span className="layer-label">Imagem principal</span>
            <span className="layer-meta faint num">
              {entry.width}×{entry.height}
            </span>
          </button>
        </li>
      </ul>

      {layers.length > 0 && (
        <p className="layers-hint faint">
          Com a ferramenta Mão, arraste a camada ativa. A imagem principal fica por baixo.
        </p>
      )}
    </section>
  )
}
