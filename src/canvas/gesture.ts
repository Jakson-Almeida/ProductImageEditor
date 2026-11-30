import { commitSelection } from '../actions/selection.ts'
import { clearMask, paintStroke, prepareMask, selectPolygon, selectRect } from '../lib/selection.ts'
import type { Bounds, Point, SelectionMode, Size, Tool } from '../types/editor.ts'

/** Um arrasto de seleção em andamento. Os pontos estão em coordenadas do documento. */
export type Gesture =
  | { kind: 'rect'; mode: SelectionMode; origin: Point; current: Point }
  | { kind: 'lasso'; mode: SelectionMode; points: Point[] }
  | { kind: 'stroke'; erase: boolean; last: Point }

/** O que desenhar por cima da imagem enquanto o arrasto não termina. */
export type GesturePreview = { kind: 'rect'; rect: Bounds } | { kind: 'lasso'; points: Point[] }

export function modeFromModifiers(event: { shiftKey: boolean; altKey: boolean }): SelectionMode {
  if (event.altKey) return 'subtract'
  if (event.shiftKey) return 'add'
  return 'replace'
}

export function startGesture(
  tool: Tool,
  point: Point,
  mode: SelectionMode,
  brushSize: number,
  doc: Size,
): Gesture | null {
  prepareMask(doc)
  switch (tool) {
    case 'rect':
      return { kind: 'rect', mode, origin: point, current: point }
    case 'lasso':
      return { kind: 'lasso', mode, points: [point] }
    case 'brush':
    case 'eraser':
      paintStroke(point, point, brushSize, tool === 'eraser')
      return { kind: 'stroke', erase: tool === 'eraser', last: point }
    default:
      return null
  }
}

export function updateGesture(gesture: Gesture, point: Point, brushSize: number) {
  switch (gesture.kind) {
    case 'rect':
      gesture.current = point
      break
    case 'lasso': {
      const last = gesture.points[gesture.points.length - 1]
      if (Math.hypot(point.x - last.x, point.y - last.y) >= 0.5) gesture.points.push(point)
      break
    }
    case 'stroke':
      paintStroke(gesture.last, point, brushSize, gesture.erase)
      gesture.last = point
      break
  }
}

/** Retângulo entre dois cantos, limitado ao documento e alinhado aos pixels. */
export function rectBetween(a: Point, b: Point, doc: Size): Bounds {
  const clampX = (value: number) => Math.round(Math.min(doc.width, Math.max(0, value)))
  const clampY = (value: number) => Math.round(Math.min(doc.height, Math.max(0, value)))
  const left = clampX(Math.min(a.x, b.x))
  const right = clampX(Math.max(a.x, b.x))
  const top = clampY(Math.min(a.y, b.y))
  const bottom = clampY(Math.max(a.y, b.y))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/** Área de um polígono (fórmula do cadarço). */
export function polygonArea(points: readonly Point[]): number {
  let twice = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    twice += a.x * b.y - b.x * a.y
  }
  return Math.abs(twice) / 2
}

export function gesturePreview(gesture: Gesture, doc: Size): GesturePreview | null {
  if (gesture.kind === 'rect') return { kind: 'rect', rect: rectBetween(gesture.origin, gesture.current, doc) }
  if (gesture.kind === 'lasso') return { kind: 'lasso', points: gesture.points }
  return null
}

/** Aplica o arrasto à máscara. Um clique sem arrastar (no modo substituir) desfaz a seleção. */
export function finishGesture(gesture: Gesture, doc: Size) {
  if (gesture.kind === 'rect') {
    const rect = rectBetween(gesture.origin, gesture.current, doc)
    if (rect.width >= 1 && rect.height >= 1) selectRect(rect, gesture.mode)
    else if (gesture.mode === 'replace') clearMask()
  } else if (gesture.kind === 'lasso') {
    if (gesture.points.length >= 3 && polygonArea(gesture.points) >= 1) selectPolygon(gesture.points, gesture.mode)
    else if (gesture.mode === 'replace') clearMask()
  }
  commitSelection()
}
