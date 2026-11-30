import type { Size } from '../types/editor.ts'

/** Fatores de escala oferecidos no diálogo (o modelo aceita 1–10). */
export const UPSCALE_PRESETS = [2, 3, 4] as const

/** Maior lado permitido depois do upscale (limite prático de canvas + memória). */
export const MAX_UPSCALE_SIDE = 8192

export const MIN_UPSCALE_SCALE = 1
export const MAX_UPSCALE_SCALE = 10

export function clampUpscaleScale(value: number): number {
  if (!Number.isFinite(value)) return 2
  // Uma casa decimal basta para o Real-ESRGAN e evita resultados enormes por acaso.
  const rounded = Math.round(value * 10) / 10
  return Math.min(MAX_UPSCALE_SCALE, Math.max(MIN_UPSCALE_SCALE, rounded))
}

export function scaledSize(doc: Size, scale: number): Size {
  const factor = clampUpscaleScale(scale)
  return {
    width: Math.max(1, Math.round(doc.width * factor)),
    height: Math.max(1, Math.round(doc.height * factor)),
  }
}

/** Motivo pelo qual o fator não pode ser usado, ou null se estiver ok. */
export function upscaleBlockedReason(doc: Size, scale: number): string | null {
  const factor = clampUpscaleScale(scale)
  if (factor < 1.1) return 'Escolha um fator maior que 1× para ampliar a imagem.'
  const next = scaledSize(doc, factor)
  if (Math.max(next.width, next.height) > MAX_UPSCALE_SIDE) {
    return `O resultado ficaria com ${next.width} × ${next.height} px. O limite é ${MAX_UPSCALE_SIDE} px no lado maior.`
  }
  return null
}
