import type { Bounds, HistoryEntry, Layer, Size } from '../types/editor.ts'
import { canvasToBlob, context2d, decodeImage, makeCanvas, makeThumbnail } from './image.ts'

/** Normaliza campos opcionais de camadas antigas (sem opacity/locked). */
export function normalizeLayer(layer: Omit<Layer, 'opacity' | 'locked'> & Partial<Pick<Layer, 'opacity' | 'locked'>>): Layer {
  const opacity =
    typeof layer.opacity === 'number' && Number.isFinite(layer.opacity)
      ? Math.min(1, Math.max(0, layer.opacity))
      : 1
  return {
    ...layer,
    opacity,
    locked: Boolean(layer.locked),
  }
}

/** Cópia rasa da lista (os blobs continuam compartilhados). */
export function cloneLayers(layers: readonly Layer[] | undefined): Layer[] {
  return layers ? layers.map((layer) => normalizeLayer({ ...layer })) : []
}

export function findLayer(layers: readonly Layer[] | undefined, id: string | null | undefined): Layer | undefined {
  return id && layers ? layers.find((layer) => layer.id === id) : undefined
}

export function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(1, Math.max(0, value))
}

/**
 * Move a camada um passo na pilha.
 * `up` = em direção ao topo (fim do array); `down` = em direção à base.
 */
export function moveLayerInStack(layers: readonly Layer[], id: string, direction: 'up' | 'down'): Layer[] | null {
  const index = layers.findIndex((layer) => layer.id === id)
  if (index < 0) return null
  const target = direction === 'up' ? index + 1 : index - 1
  if (target < 0 || target >= layers.length) return null
  const next = [...layers]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

/** Reordena pelo índice do array (0 = base). */
export function reorderLayers(layers: readonly Layer[], fromIndex: number, toIndex: number): Layer[] | null {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= layers.length ||
    toIndex >= layers.length ||
    fromIndex === toIndex
  ) {
    return null
  }
  const next = [...layers]
  const [item] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, item)
  return next
}

/**
 * Recorta a caixa da seleção e aplica a máscara como alfa, para enviar só a
 * região escolhida ao removedor de fundo.
 */
export function cropMaskedRegion(
  source: CanvasImageSource,
  mask: CanvasImageSource,
  region: Bounds,
): HTMLCanvasElement {
  const width = Math.max(1, Math.round(region.width))
  const height = Math.max(1, Math.round(region.height))
  const canvas = makeCanvas(width, height)
  const context = context2d(canvas)
  context.drawImage(source, -region.x, -region.y)
  context.globalCompositeOperation = 'destination-in'
  context.drawImage(mask, -region.x, -region.y)
  context.globalCompositeOperation = 'source-over'
  return canvas
}

/** Cola o recorte (já sem fundo) na imagem base, só dentro da máscara. */
export async function compositeCutoutOnBase(
  base: CanvasImageSource,
  cutout: CanvasImageSource,
  mask: CanvasImageSource,
  region: Bounds,
  doc: Size,
): Promise<Blob> {
  const canvas = makeCanvas(doc.width, doc.height)
  const context = context2d(canvas)
  context.drawImage(base, 0, 0)
  // Limpa a área selecionada e desenha o recorte no lugar.
  context.save()
  context.beginPath()
  // destination-out com a máscara: deixa transparente onde a seleção existe.
  context.globalCompositeOperation = 'destination-out'
  context.drawImage(mask, 0, 0)
  context.restore()
  context.drawImage(cutout, region.x, region.y, region.width, region.height)
  return canvasToBlob(canvas, 'image/png')
}

/** Desenha a imagem principal e as camadas visíveis num canvas do tamanho do documento. */
export async function flattenEntry(entry: HistoryEntry): Promise<HTMLCanvasElement> {
  const canvas = makeCanvas(entry.width, entry.height)
  const context = context2d(canvas)
  if (entry.baseVisible !== false) {
    const base = await decodeImage(entry.blob)
    try {
      context.drawImage(base, 0, 0)
    } finally {
      base.close()
    }
  }
  for (const layer of entry.layers ?? []) {
    if (!layer.visible) continue
    const bitmap = await decodeImage(layer.blob)
    try {
      const opacity = clampOpacity(layer.opacity ?? 1)
      context.globalAlpha = opacity
      context.drawImage(bitmap, layer.x, layer.y, layer.width, layer.height)
      context.globalAlpha = 1
    } finally {
      bitmap.close()
    }
  }
  return canvas
}

export async function thumbnailForEntry(
  entry: Pick<HistoryEntry, 'blob' | 'width' | 'height' | 'layers' | 'baseVisible'>,
): Promise<string> {
  const hasVisibleOverlay = entry.layers?.some((layer) => layer.visible)
  if (entry.baseVisible !== false && !hasVisibleOverlay) {
    const bitmap = await decodeImage(entry.blob)
    try {
      return makeThumbnail(bitmap, { width: entry.width, height: entry.height })
    } finally {
      bitmap.close()
    }
  }
  const flat = await flattenEntry(entry as HistoryEntry)
  return makeThumbnail(flat, flat)
}

export function layerBounds(layer: Pick<Layer, 'x' | 'y' | 'width' | 'height'>): Bounds {
  return { x: layer.x, y: layer.y, width: layer.width, height: layer.height }
}

/** Hit-test em coordenadas do documento (camadas de cima para baixo). */
export function hitTestLayer(layers: readonly Layer[] | undefined, point: { x: number; y: number }): Layer | undefined {
  if (!layers) return undefined
  for (let index = layers.length - 1; index >= 0; index--) {
    const layer = layers[index]
    if (!layer.visible) continue
    if (
      point.x >= layer.x &&
      point.y >= layer.y &&
      point.x < layer.x + layer.width &&
      point.y < layer.y + layer.height
    ) {
      return layer
    }
  }
  return undefined
}
