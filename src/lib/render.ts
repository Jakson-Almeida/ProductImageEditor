import { selectDocSize, type EditorState } from '../store/editor.ts'
import { context2d, makeCanvas, peekBitmap } from './image.ts'

let checker: HTMLCanvasElement | null = null

/** Xadrez que aparece atrás das áreas transparentes da imagem. */
function checkerTile(): HTMLCanvasElement {
  if (checker) return checker
  checker = makeCanvas(16, 16)
  const context = context2d(checker)
  context.fillStyle = '#3a3c44'
  context.fillRect(0, 0, 16, 16)
  context.fillStyle = '#2d2f36'
  context.fillRect(0, 0, 8, 8)
  context.fillRect(8, 8, 8, 8)
  return checker
}

/** Desenha o documento (e o realce da seleção) no canvas principal. */
export function renderScene(canvas: HTMLCanvasElement, state: EditorState, selectionTint: HTMLCanvasElement | null) {
  const { viewport, view } = state
  const ratio = window.devicePixelRatio || 1
  const pixelWidth = Math.max(1, Math.round(viewport.width * ratio))
  const pixelHeight = Math.max(1, Math.round(viewport.height * ratio))
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }

  const context = context2d(canvas)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, pixelWidth, pixelHeight)

  const doc = selectDocSize(state)
  const bitmap = peekBitmap(state.displayedId)
  if (!doc || !bitmap) return

  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  const x = view.x
  const y = view.y
  const width = doc.width * view.zoom
  const height = doc.height * view.zoom

  context.save()
  context.shadowColor = 'rgba(0, 0, 0, 0.55)'
  context.shadowBlur = 28
  context.shadowOffsetY = 8
  context.fillStyle = '#000'
  context.fillRect(x, y, width, height)
  context.restore()

  const pattern = context.createPattern(checkerTile(), 'repeat')
  if (pattern) {
    context.fillStyle = pattern
    context.fillRect(x, y, width, height)
  }

  // Ampliando bastante, mostra os pixels nítidos em vez de borrados.
  context.imageSmoothingEnabled = view.zoom < 4
  context.imageSmoothingQuality = view.zoom < 1 ? 'high' : 'low'
  context.drawImage(bitmap, x, y, width, height)

  if (selectionTint) {
    context.drawImage(selectionTint, x, y, width, height)
  }
}
