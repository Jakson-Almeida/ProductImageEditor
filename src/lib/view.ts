import type { Point, Size, ViewState } from '../types/editor.ts'

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 32

const ZOOM_STEPS = [0.05, 0.1, 0.125, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32]

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Próximo degrau de zoom acima (direction > 0) ou abaixo do atual. */
export function stepZoom(zoom: number, direction: number): number {
  const tolerance = zoom * 0.001
  if (direction > 0) return ZOOM_STEPS.find((step) => step > zoom + tolerance) ?? MAX_ZOOM
  return [...ZOOM_STEPS].reverse().find((step) => step < zoom - tolerance) ?? MIN_ZOOM
}

/** Muda o zoom mantendo fixo o ponto da imagem que está sob `anchor` (em pixels de tela). */
export function zoomAt(view: ViewState, zoom: number, anchor: Point): ViewState {
  const next = clampZoom(zoom)
  const scale = next / view.zoom
  return {
    zoom: next,
    x: anchor.x - (anchor.x - view.x) * scale,
    y: anchor.y - (anchor.y - view.y) * scale,
  }
}

/** Centraliza o documento na área visível, encolhendo se não couber. */
export function fitView(doc: Size, viewport: Size, padding = 32, maxZoom = 1): ViewState {
  if (doc.width <= 0 || doc.height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return { zoom: 1, x: 0, y: 0 }
  }
  const availableWidth = Math.max(1, viewport.width - padding * 2)
  const availableHeight = Math.max(1, viewport.height - padding * 2)
  const zoom = clampZoom(Math.min(availableWidth / doc.width, availableHeight / doc.height, maxZoom))
  return {
    zoom,
    x: (viewport.width - doc.width * zoom) / 2,
    y: (viewport.height - doc.height * zoom) / 2,
  }
}

export function screenToDoc(view: ViewState, point: Point): Point {
  return { x: (point.x - view.x) / view.zoom, y: (point.y - view.y) / view.zoom }
}

export function formatZoom(zoom: number): string {
  const percent = zoom * 100
  return `${percent < 10 ? percent.toFixed(1).replace(/\.0$/, '').replace('.', ',') : Math.round(percent)}%`
}
