import { renderScene } from '../lib/render.ts'
import { useEditor } from '../store/editor.ts'

/**
 * Redesenha a área de trabalho sempre que o estado relevante muda, no máximo
 * uma vez por quadro. Fica fora do React para não re-renderizar componentes a
 * cada movimento do mouse.
 */
export class StageRenderer {
  private frame = 0
  private readonly unsubscribe: () => void
  private readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.unsubscribe = useEditor.subscribe((state, previous) => {
      if (
        state.view !== previous.view ||
        state.viewport !== previous.viewport ||
        state.displayedId !== previous.displayedId ||
        state.history !== previous.history
      ) {
        this.invalidate()
      }
    })
    this.invalidate()
  }

  invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw)
  }

  private draw = () => {
    this.frame = 0
    renderScene(this.canvas, useEditor.getState(), null)
  }

  dispose() {
    this.unsubscribe()
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }
}
