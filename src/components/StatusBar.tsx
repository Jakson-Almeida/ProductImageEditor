import { useShallow } from 'zustand/react/shallow'
import { formatZoom } from '../lib/view.ts'
import { fitToScreen, selectDocSize, setZoom, useEditor } from '../store/editor.ts'
import { TOOLS } from '../tools.ts'

const ZOOM_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8]

export function StatusBar() {
  const zoom = useEditor((state) => state.view.zoom)
  const doc = useEditor(useShallow(selectDocSize))
  const selection = useEditor((state) => state.selection)
  const tool = useEditor((state) => state.tool)
  const autosavedAt = useEditor((state) => state.autosavedAt)
  const projectFileName = useEditor((state) => state.projectFileName)
  const dirty = useEditor((state) => state.dirty)

  return (
    <footer className="statusbar">
      <select
        className="select zoom-select"
        aria-label="Zoom"
        title="Zoom"
        disabled={!doc}
        value="current"
        onChange={(event) => {
          if (event.target.value === 'fit') fitToScreen()
          else setZoom(Number(event.target.value))
        }}
      >
        <option value="current" hidden>
          {formatZoom(zoom)}
        </option>
        <option value="fit">Ajustar à tela</option>
        {ZOOM_PRESETS.map((preset) => (
          <option key={preset} value={preset}>
            {formatZoom(preset)}
          </option>
        ))}
      </select>

      <span className="status-divider" />
      <span className="num">{doc ? `${doc.width} × ${doc.height} px` : 'Nenhuma imagem'}</span>

      {selection && (
        <>
          <span className="status-divider" />
          <span className="num">
            Seleção: {selection.width} × {selection.height} px
          </span>
        </>
      )}

      <span className="status-spacer" />
      {doc && <span className="status-hint">{TOOLS.find((item) => item.id === tool)?.hint}</span>}

      {doc && (
        <>
          <span className="status-divider" />
          <span
            className="status-save"
            title={
              projectFileName
                ? dirty
                  ? `Há alterações que ainda não foram gravadas em ${projectFileName} (Ctrl+S).`
                  : `Projeto gravado em ${projectFileName}.`
                : 'O projeto é salvo automaticamente neste navegador. Use Ctrl+S para gravar em um arquivo.'
            }
          >
            {projectFileName && `${projectFileName}${dirty ? ' (alterado)' : ''} · `}
            {autosavedAt
              ? `Salvo automaticamente às ${new Date(autosavedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
              : 'Salvando…'}
          </span>
        </>
      )}
    </footer>
  )
}
