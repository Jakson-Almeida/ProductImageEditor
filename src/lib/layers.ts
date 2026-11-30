import type { Bounds, HistoryEntry, Layer, Size } from '../types/editor.ts'
import { canvasToBlob, context2d, decodeImage, makeCanvas, makeThumbnail } from './image.ts'

/** Cópia rasa da lista (os blobs continuam compartilhados). */
export function cloneLayers(layers: readonly Layer[] | undefined): Layer[] {
  return layers ? layers.map((layer) => ({ ...layer })) : []
}

export function findLayer(layers: readonly Layer[] | undefined, id: string | null | undefined): Layer | undefined {
  return id && layers ? layers.find((layer) => layer.id === id) : undefined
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
  const base = await decodeImage(entry.blob)
  try {
    context.drawImage(base, 0, 0)
  } finally {
    base.close()
  }
  for (const layer of entry.layers ?? []) {
    if (!layer.visible) continue
    const bitmap = await decodeImage(layer.blob)
    try {
      context.drawImage(bitmap, layer.x, layer.y, layer.width, layer.height)
    } finally {
      bitmap.close()
    }
  }
  return canvas
}

export async function thumbnailForEntry(entry: Pick<HistoryEntry, 'blob' | 'width' | 'height' | 'layers'>): Promise<string> {
  if (!entry.layers?.some((layer) => layer.visible)) {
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
