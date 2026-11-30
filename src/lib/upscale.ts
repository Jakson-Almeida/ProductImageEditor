import type { HistoryEntry, Layer, Size } from '../types/editor.ts'
import { findLayer } from './layers.ts'

/** Fatores de escala oferecidos no diálogo (o modelo aceita 1–10). */
export const UPSCALE_PRESETS = [2, 3, 4] as const

/** Maior lado permitido depois do upscale (limite prático de canvas + memória). */
export const MAX_UPSCALE_SIDE = 8192

export const MIN_UPSCALE_SCALE = 1
export const MAX_UPSCALE_SCALE = 10

export type UpscaleTarget =
  | { kind: 'base'; label: string; width: number; height: number }
  | { kind: 'layer'; layer: Layer; label: string; width: number; height: number }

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

/**
 * Alvo do upscale: a camada ativa, se houver; senão a imagem principal.
 * A composição inteira não é mais achatada automaticamente.
 */
export function resolveUpscaleTarget(
  entry: Pick<HistoryEntry, 'width' | 'height' | 'layers'>,
  activeLayerId: string | null,
): UpscaleTarget {
  const layer = findLayer(entry.layers, activeLayerId)
  if (layer) {
    return {
      kind: 'layer',
      layer,
      label: layer.name,
      width: layer.width,
      height: layer.height,
    }
  }
  return {
    kind: 'base',
    label: 'Imagem principal',
    width: entry.width,
    height: entry.height,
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

/** Escala a geometria das camadas junto com a imagem principal. */
export function scaleLayerGeometry(layers: readonly Layer[] | undefined, scale: number): Layer[] {
  const factor = clampUpscaleScale(scale)
  return (layers ?? []).map((layer) => ({
    ...layer,
    x: Math.round(layer.x * factor),
    y: Math.round(layer.y * factor),
    width: Math.max(1, Math.round(layer.width * factor)),
    height: Math.max(1, Math.round(layer.height * factor)),
  }))
}
