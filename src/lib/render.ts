import { selectCurrentEntry, selectDocSize, type EditorState } from '../store/editor.ts'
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
  const entry = selectCurrentEntry(state)
  const bitmap = peekBitmap(state.displayedId)
  if (!doc || !bitmap || !entry) return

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
  if (entry.baseVisible !== false) {
    context.drawImage(bitmap, x, y, width, height)
  }

  for (const layer of entry.layers ?? []) {
    if (!layer.visible) continue
    const layerBitmap = peekBitmap(layer.id)
    if (!layerBitmap) continue
    const drag = state.layerDrag?.id === layer.id ? state.layerDrag : null
    const lx = x + (layer.x + (drag?.dx ?? 0)) * view.zoom
    const ly = y + (layer.y + (drag?.dy ?? 0)) * view.zoom
    const lw = layer.width * view.zoom
    const lh = layer.height * view.zoom
    const opacity =
      typeof layer.opacity === 'number' && Number.isFinite(layer.opacity)
        ? Math.min(1, Math.max(0, layer.opacity))
        : 1
    context.save()
    context.globalAlpha = opacity
    context.drawImage(layerBitmap, lx, ly, lw, lh)
    context.restore()

    if (state.activeLayerId === layer.id) {
      context.save()
      context.strokeStyle = layer.locked ? 'rgba(255, 180, 120, 0.95)' : 'rgba(169, 170, 255, 0.95)'
      context.lineWidth = 1
      context.setLineDash([4, 3])
      context.strokeRect(lx + 0.5, ly + 0.5, Math.max(0, lw - 1), Math.max(0, lh - 1))
      context.restore()
    }
  }

  if (selectionTint) {
    context.drawImage(selectionTint, x, y, width, height)
  }
}
