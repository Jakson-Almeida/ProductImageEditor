import { context2d, makeCanvas } from '../lib/image.ts'
import { findEdgePixels } from '../lib/mask.ts'
import { renderScene } from '../lib/render.ts'
import { getMaskCanvas } from '../lib/selection.ts'
import { useEditor, type EditorState } from '../store/editor.ts'
import type { Point } from '../types/editor.ts'
import type { GesturePreview } from './gesture.ts'

const SELECTION_TINT = 'rgba(105, 106, 255, 0.2)'
const ANTS_INTERVAL_MS = 110
/** Comprimento, em pixels, de cada traço claro ou escuro do contorno. */
const ANTS_DASH = 4
const ANT_LIGHT = 0xffffffff
const ANT_DARK = 0xff141414

/**
 * Desenha a área de trabalho: a imagem em um canvas e, por cima, o contorno
 * animado da seleção, a prévia do arrasto e o cursor do pincel.
 *
 * Fica fora do React para não re-renderizar componentes a cada movimento do
 * mouse; redesenha no máximo uma vez por quadro.
 */
export class StageRenderer {
  /** Forma do arrasto em andamento (retângulo ou laço). */
  preview: GesturePreview | null = null
  /** Posição do ponteiro na tela enquanto o pincel ou a borracha estão ativos. */
  brushCursor: Point | null = null

  private readonly canvas: HTMLCanvasElement
  private readonly overlay: HTMLCanvasElement
  private readonly scratch = makeCanvas(1, 1)
  private readonly unsubscribe: () => void
  private readonly timer: number

  private frame = 0
  private sceneDirty = true
  private tintDirty = true
  private edgesDirty = true
  /** Há um traço de pincel em andamento que ainda não chegou ao estado. */
  private painting = false

  private tint: HTMLCanvasElement | null = null
  private edges: Uint32Array = new Uint32Array(0)
  private ants: ImageData | null = null
  private phase = 0

  constructor(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.canvas = canvas
    this.overlay = overlay
    this.unsubscribe = useEditor.subscribe((state, previous) => {
      const viewChanged = state.view !== previous.view || state.viewport !== previous.viewport
      const maskChanged = state.maskVersion !== previous.maskVersion
      if (maskChanged) {
        this.painting = false
        this.tintDirty = true
      }
      if (viewChanged || maskChanged) this.edgesDirty = true
      if (
        viewChanged ||
        maskChanged ||
        state.displayedId !== previous.displayedId ||
        state.history !== previous.history ||
        state.activeLayerId !== previous.activeLayerId ||
        state.layerDrag !== previous.layerDrag
      ) {
        this.sceneDirty = true
        this.requestFrame()
      } else if (state.brushSize !== previous.brushSize || state.tool !== previous.tool) {
        this.requestFrame()
      }
    })
    this.timer = window.setInterval(() => {
      if (this.edges.length === 0) return
      this.phase = (this.phase + 1) % (ANTS_DASH * 2)
      this.requestFrame()
    }, ANTS_INTERVAL_MS)
    this.requestFrame()
  }

  /** A máscara foi pintada diretamente (traço do pincel), sem passar pelo estado. */
  maskPainted() {
    this.painting = true
    this.tintDirty = true
    this.edgesDirty = true
    this.sceneDirty = true
    this.requestFrame()
  }

  /** Só a camada de cima mudou (prévia do arrasto ou cursor do pincel). */
  invalidateOverlay() {
    this.requestFrame()
  }

  dispose() {
    this.unsubscribe()
    window.clearInterval(this.timer)
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private requestFrame() {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw)
  }

  private draw = () => {
    this.frame = 0
    const state = useEditor.getState()
    const selecting = state.selection !== null || this.painting

    if (this.sceneDirty) {
      if (this.tintDirty) this.rebuildTint()
      renderScene(this.canvas, state, selecting ? this.tint : null)
      this.sceneDirty = false
    }
    if (this.edgesDirty) this.rebuildEdges(state, selecting)
    this.drawOverlay(state)
  }

  /** Cópia da máscara pintada com a cor de realce da seleção. */
  private rebuildTint() {
    this.tintDirty = false
    const mask = getMaskCanvas()
    if (!mask) {
      this.tint = null
      return
    }
    if (!this.tint || this.tint.width !== mask.width || this.tint.height !== mask.height) {
      this.tint = makeCanvas(mask.width, mask.height)
    }
    const context = context2d(this.tint)
    context.globalCompositeOperation = 'copy'
    context.drawImage(mask, 0, 0)
    context.globalCompositeOperation = 'source-in'
    context.fillStyle = SELECTION_TINT
    context.fillRect(0, 0, mask.width, mask.height)
    context.globalCompositeOperation = 'source-over'
  }

  /** Recalcula, na resolução da tela, quais pixels formam o contorno da seleção. */
  private rebuildEdges(state: EditorState, selecting: boolean) {
    this.edgesDirty = false
    const width = Math.max(1, Math.floor(state.viewport.width))
    const height = Math.max(1, Math.floor(state.viewport.height))
    if (this.overlay.width !== width || this.overlay.height !== height) {
      this.overlay.width = width
      this.overlay.height = height
    }

    // Apaga o contorno anterior do buffer reaproveitado.
    if (this.ants && (this.ants.width !== width || this.ants.height !== height)) this.ants = null
    if (this.ants) {
      const pixels = new Uint32Array(this.ants.data.buffer)
      for (const index of this.edges) pixels[index] = 0
    }

    const mask = getMaskCanvas()
    if (!mask || !selecting) {
      this.edges = new Uint32Array(0)
      return
    }

    if (this.scratch.width !== width || this.scratch.height !== height) {
      this.scratch.width = width
      this.scratch.height = height
    }
    const context = context2d(this.scratch, true)
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, width, height)
    context.imageSmoothingEnabled = false
    context.setTransform(state.view.zoom, 0, 0, state.view.zoom, state.view.x, state.view.y)
    context.drawImage(mask, 0, 0)

    const { data } = context.getImageData(0, 0, width, height)
    this.edges = findEdgePixels(data, width, height, { stride: 4, offset: 3 })
    if (!this.ants) this.ants = new ImageData(width, height)
  }

  private drawOverlay(state: EditorState) {
    const { width, height } = this.overlay
    const context = context2d(this.overlay)
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, width, height)

    if (this.ants && this.edges.length > 0) {
      const pixels = new Uint32Array(this.ants.data.buffer)
      const period = ANTS_DASH * 2
      for (const index of this.edges) {
        const x = index % width
        const y = (index - x) / width
        pixels[index] = (x + y + this.phase) % period < ANTS_DASH ? ANT_LIGHT : ANT_DARK
      }
      context.putImageData(this.ants, 0, 0)
    }

    this.drawPreview(context, state)
    this.drawBrushCursor(context, state)
  }

  private drawPreview(context: CanvasRenderingContext2D, state: EditorState) {
    const preview = this.preview
    if (!preview) return
    const { zoom, x, y } = state.view

    // O caminho é montado em coordenadas do documento e traçado em pixels de tela.
    context.save()
    context.setTransform(zoom, 0, 0, zoom, x, y)
    context.beginPath()
    if (preview.kind === 'rect') {
      context.rect(preview.rect.x, preview.rect.y, preview.rect.width, preview.rect.height)
    } else {
      const [first, ...rest] = preview.points
      context.moveTo(first.x, first.y)
      for (const point of rest) context.lineTo(point.x, point.y)
      context.closePath()
    }
    context.restore()

    context.save()
    context.lineWidth = 1
    context.setLineDash([ANTS_DASH, ANTS_DASH])
    context.strokeStyle = '#141414'
    context.stroke()
    context.lineDashOffset = ANTS_DASH
    context.strokeStyle = '#fff'
    context.stroke()
    context.restore()
  }

  private drawBrushCursor(context: CanvasRenderingContext2D, state: EditorState) {
    const cursor = this.brushCursor
    if (!cursor || (state.tool !== 'brush' && state.tool !== 'eraser')) return
    const radius = Math.max(1, (state.brushSize * state.view.zoom) / 2)
    context.save()
    context.lineWidth = 1
    context.beginPath()
    context.arc(cursor.x, cursor.y, radius + 1, 0, Math.PI * 2)
    context.strokeStyle = 'rgba(0, 0, 0, 0.7)'
    context.stroke()
    context.beginPath()
    context.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2)
    context.strokeStyle = '#fff'
    context.stroke()
    context.restore()
  }
}
