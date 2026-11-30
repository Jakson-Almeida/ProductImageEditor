import type { Bounds, Point, SelectionMode, Size } from '../types/editor.ts'
import { canvasToBlob, context2d, decodeImage, makeCanvas } from './image.ts'
import { extractAlpha, maskBounds } from './mask.ts'

/*
 * Máscara de seleção do documento: um canvas do tamanho da imagem, branco opaco
 * onde está selecionado e transparente no resto. Fica fora do estado do React
 * porque muda a cada movimento do pincel.
 */

let mask: HTMLCanvasElement | null = null

export function getMaskCanvas(): HTMLCanvasElement | null {
  return mask
}

/** Garante uma máscara do tamanho do documento. Mudando o tamanho, a seleção é descartada. */
export function prepareMask(size: Size): HTMLCanvasElement {
  if (!mask || mask.width !== size.width || mask.height !== size.height) {
    mask = makeCanvas(size.width, size.height)
    context2d(mask, true)
  }
  return mask
}

export function discardMask() {
  mask = null
}

function maskContext(): CanvasRenderingContext2D | null {
  return mask ? context2d(mask, true) : null
}

function beginShape(mode: SelectionMode): CanvasRenderingContext2D | null {
  const context = maskContext()
  if (!context || !mask) return null
  context.globalCompositeOperation = 'source-over'
  if (mode === 'replace') context.clearRect(0, 0, mask.width, mask.height)
  if (mode === 'subtract') context.globalCompositeOperation = 'destination-out'
  context.fillStyle = '#fff'
  context.strokeStyle = '#fff'
  return context
}

export function clearMask() {
  if (mask) maskContext()?.clearRect(0, 0, mask.width, mask.height)
}

export function fillMask() {
  beginShape('replace')?.fillRect(0, 0, mask!.width, mask!.height)
}

export function invertMask() {
  const context = maskContext()
  if (!context || !mask) return
  // "xor" com um retângulo opaco troca o que estava selecionado pelo que não estava.
  context.globalCompositeOperation = 'xor'
  context.fillStyle = '#fff'
  context.fillRect(0, 0, mask.width, mask.height)
  context.globalCompositeOperation = 'source-over'
}

export function selectRect(rect: Bounds, mode: SelectionMode) {
  beginShape(mode)?.fillRect(rect.x, rect.y, rect.width, rect.height)
}

export function selectPolygon(points: readonly Point[], mode: SelectionMode) {
  const context = beginShape(mode)
  if (!context || points.length < 3) return
  context.beginPath()
  context.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) context.lineTo(points[i].x, points[i].y)
  context.closePath()
  context.fill()
}

/** Traço do pincel (ou da borracha) de seleção entre dois pontos. */
export function paintStroke(from: Point, to: Point, size: number, erase: boolean) {
  const context = beginShape(erase ? 'subtract' : 'add')
  if (!context) return
  context.lineWidth = size
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(from.x, from.y)
  // Um toque sem arrastar ainda precisa deixar um ponto redondo.
  context.lineTo(to.x + (from.x === to.x && from.y === to.y ? 0.01 : 0), to.y)
  context.stroke()
}

export function readMaskAlpha(): Uint8ClampedArray | null {
  const context = maskContext()
  if (!context || !mask) return null
  return extractAlpha(context.getImageData(0, 0, mask.width, mask.height).data)
}

/** Caixa que envolve a seleção atual, ou null quando não há nada selecionado. */
export function measureMask(): Bounds | null {
  const context = maskContext()
  if (!context || !mask) return null
  const { data } = context.getImageData(0, 0, mask.width, mask.height)
  return maskBounds(data, mask.width, mask.height, { stride: 4, offset: 3 })
}

export async function maskToBlob(): Promise<Blob | null> {
  return mask ? canvasToBlob(mask, 'image/png') : null
}

export async function maskFromBlob(blob: Blob, size: Size) {
  const bitmap = await decodeImage(blob)
  const context = context2d(prepareMask(size), true)
  context.globalCompositeOperation = 'source-over'
  context.clearRect(0, 0, size.width, size.height)
  context.drawImage(bitmap, 0, 0, size.width, size.height)
  bitmap.close()
}
