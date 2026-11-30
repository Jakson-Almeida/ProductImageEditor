import type { Size } from '../types/editor.ts'
import { canvasToBlob, context2d, makeCanvas } from './image.ts'

export type ExportFormat = 'png' | 'jpeg' | 'webp'

export interface ExportFormatInfo {
  label: string
  mime: string
  extension: string
  /** Aceita o controle de qualidade (compressão com perdas). */
  lossy: boolean
  /** Preserva transparência. */
  alpha: boolean
}

export const EXPORT_FORMATS: Record<ExportFormat, ExportFormatInfo> = {
  png: { label: 'PNG', mime: 'image/png', extension: 'png', lossy: false, alpha: true },
  jpeg: { label: 'JPEG', mime: 'image/jpeg', extension: 'jpg', lossy: true, alpha: false },
  webp: { label: 'WebP', mime: 'image/webp', extension: 'webp', lossy: true, alpha: true },
}

/** Limite de lado dos canvas nos navegadores atuais. */
export const MAX_EXPORT_SIDE = 16384

export interface ExportOptions {
  format: ExportFormat
  /** De 1 a 100; só vale para formatos com perdas. */
  quality: number
  width: number
  height: number
  /** Cor de fundo (#rrggbb), ou null para manter a transparência quando o formato permite. */
  background: string | null
}

export function clampSide(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(MAX_EXPORT_SIDE, Math.max(1, Math.round(value)))
}

/** Tamanho de saída a partir de uma escala em porcentagem. */
export function sizeFromScale(doc: Size, percent: number): Size {
  return { width: clampSide((doc.width * percent) / 100), height: clampSide((doc.height * percent) / 100) }
}

/** Ao mudar um lado com a proporção travada, calcula o outro lado. */
export function sizeFromSide(doc: Size, side: 'width' | 'height', value: number): Size {
  const fixed = clampSide(value)
  if (side === 'width') return { width: fixed, height: clampSide((fixed * doc.height) / doc.width) }
  return { width: clampSide((fixed * doc.width) / doc.height), height: fixed }
}

export function scalePercent(doc: Size, size: Size): number {
  return Math.round((size.width / doc.width) * 1000) / 10
}

/** Um formato sem transparência sempre precisa de uma cor de fundo. */
export function effectiveBackground(options: Pick<ExportOptions, 'format' | 'background'>): string | null {
  if (EXPORT_FORMATS[options.format].alpha) return options.background
  return options.background ?? '#ffffff'
}

export function exportFileName(name: string, format: ExportFormat): string {
  return `${name}.${EXPORT_FORMATS[format].extension}`
}

export async function renderExport(source: CanvasImageSource, options: ExportOptions): Promise<Blob> {
  const info = EXPORT_FORMATS[options.format]
  const canvas = makeCanvas(clampSide(options.width), clampSide(options.height))
  const context = context2d(canvas)
  const background = effectiveBackground(options)
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)

  const quality = info.lossy ? Math.min(100, Math.max(1, options.quality)) / 100 : undefined
  const blob = await canvasToBlob(canvas, info.mime, quality)
  // Navegadores sem suporte ao formato devolvem PNG em silêncio.
  if (blob.type !== info.mime) {
    throw new Error(`Este navegador não consegue exportar em ${info.label}. Escolha outro formato.`)
  }
  return blob
}
