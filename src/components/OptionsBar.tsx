import { Contrast, Plus, Redo2, SquareDashed, Undo2 } from 'lucide-react'
import { redo, undo } from '../actions/document.ts'
import { clearSelection, invertSelection, selectAll } from '../actions/selection.ts'
import { MAX_BRUSH, MIN_BRUSH, setBrushSize, useEditor } from '../store/editor.ts'
import { canRedo, canUndo } from '../store/history.ts'

export function OptionsBar() {
  const undoable = useEditor((state) => canUndo(state.history))
  const redoable = useEditor((state) => canRedo(state.history))
  const hasDoc = useEditor((state) => state.history.index >= 0)
  const hasSelection = useEditor((state) => state.selection !== null)
  const brushSize = useEditor((state) => state.brushSize)

  return (
    <div className="optionsbar">
      <button type="button" className="icon-btn" title="Desfazer (Ctrl+Z)" disabled={!undoable} onClick={undo}>
        <Undo2 size={17} />
      </button>
      <button type="button" className="icon-btn" title="Refazer (Ctrl+Y)" disabled={!redoable} onClick={redo}>
        <Redo2 size={17} />
      </button>

      <span className="divider" />

      <label className="brush-size" title="Tamanho do pincel e da borracha de seleção ([ e ])">
        <span className="muted">Tamanho do pincel:</span>
        <input
          type="range"
          min={MIN_BRUSH}
          max={MAX_BRUSH}
          value={brushSize}
          onChange={(event) => setBrushSize(Number(event.target.value))}
        />
        <span className="num brush-size-value">{brushSize} px</span>
      </label>

      <span className="divider" />

      <button type="button" className="btn" disabled={!hasDoc} title="Selecionar tudo (Ctrl+A)" onClick={selectAll}>
        <Plus size={14} />
        Selecionar tudo
      </button>
      <button
        type="button"
        className="btn"
        disabled={!hasSelection}
        title="Limpar seleção (Ctrl+D)"
        onClick={clearSelection}
      >
        <SquareDashed size={14} />
        Limpar seleção
      </button>
      <button
        type="button"
        className="btn"
        disabled={!hasDoc}
        title="Inverter seleção (Ctrl+I)"
        onClick={invertSelection}
      >
        <Contrast size={14} />
        Inverter
      </button>
    </div>
  )
}
