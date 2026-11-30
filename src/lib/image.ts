import type { Size } from '../types/editor.ts'

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}

export function context2d(canvas: HTMLCanvasElement, readback = false): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', readback ? { willReadFrequently: true } : undefined)
  if (!context) throw new Error('Este navegador não conseguiu criar um canvas 2D.')
  return context
}

export async function decodeImage(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob)
  } catch {
    throw new Error('Não foi possível ler a imagem. O arquivo pode estar corrompido ou em um formato não suportado.')
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Não foi possível codificar a imagem.'))),
      type,
      quality,
    )
  })
}

/** Maior tamanho com a mesma proporção cujo lado maior não passa de `maxSide`. Nunca amplia. */
export function fitWithin(size: Size, maxSide: number): Size {
  const scale = Math.min(1, maxSide / Math.max(size.width, size.height))
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  }
}

/** Desenha `source` redimensionado em um canvas novo, com suavização de alta qualidade. */
export function drawScaled(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = makeCanvas(width, height)
  const context = context2d(canvas)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function hasTransparency(canvas: HTMLCanvasElement): boolean {
  const { data } = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) return true
  }
  return false
}

/** Data URL para enviar ao modelo: JPEG deixa o envio bem menor; PNG só quando há transparência. */
export function encodeReference(canvas: HTMLCanvasElement, keepAlpha = hasTransparency(canvas)): string {
  return keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92)
}

export function makeThumbnail(source: CanvasImageSource, size: Size, maxSide = 112): string {
  const target = fitWithin(size, maxSide)
  const canvas = makeCanvas(target.width, target.height)
  const context = context2d(canvas)
  context.fillStyle = '#2a2c33'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.72)
}

/* Cache dos bitmaps decodificados, por id da entrada do histórico. */

const MAX_CACHED_BITMAPS = 8
const bitmaps = new Map<string, ImageBitmap>()

export function cacheBitmap(id: string, bitmap: ImageBitmap) {
  bitmaps.delete(id)
  bitmaps.set(id, bitmap)
  while (bitmaps.size > MAX_CACHED_BITMAPS) {
    const oldest = bitmaps.keys().next().value as string
    bitmaps.get(oldest)?.close()
    bitmaps.delete(oldest)
  }
}

export function peekBitmap(id: string | null | undefined): ImageBitmap | undefined {
  return id ? bitmaps.get(id) : undefined
}

export async function getBitmap(entry: { id: string; blob: Blob }): Promise<ImageBitmap> {
  const cached = bitmaps.get(entry.id)
  if (cached) {
    // Reinsere para marcar como usado recentemente.
    bitmaps.delete(entry.id)
    bitmaps.set(entry.id, cached)
    return cached
  }
  const bitmap = await decodeImage(entry.blob)
  cacheBitmap(entry.id, bitmap)
  return bitmap
}

export function dropBitmaps(ids: Iterable<string>) {
  for (const id of ids) {
    bitmaps.get(id)?.close()
    bitmaps.delete(id)
  }
}

export function clearBitmaps() {
  dropBitmaps([...bitmaps.keys()])
}
