import { Fragment } from 'react'
import { setTool, useEditor } from '../store/editor.ts'
import { TOOLS } from '../tools.ts'

export function Toolbox() {
  const tool = useEditor((state) => state.tool)
  return (
    <aside className="toolbox" aria-label="Ferramentas">
      {TOOLS.map(({ id, label, shortcut, icon: Icon, group }) => (
        <Fragment key={id}>
          {group && <span className="toolbox-separator" />}
          <button
            type="button"
            className={`icon-btn tool-btn${tool === id ? ' active' : ''}`}
            title={`${label} (${shortcut})`}
            aria-label={label}
            aria-pressed={tool === id}
            // Clicar não tira o foco da área de trabalho, então Espaço continua movendo a imagem.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setTool(id)}
          >
            <Icon size={18} />
          </button>
        </Fragment>
      ))}
    </aside>
  )
}
