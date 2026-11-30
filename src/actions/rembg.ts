import { describeApiError, requestRemoveBackground } from '../lib/apiClient.ts'
import { canvasToBlob, context2d, decodeImage, encodeReference, getBitmap, makeCanvas } from '../lib/image.ts'
import { cloneLayers, compositeCutoutOnBase, cropMaskedRegion } from '../lib/layers.ts'
import { getMaskCanvas } from '../lib/selection.ts'
import { notify, selectCurrentEntry, useEditor } from '../store/editor.ts'
import { recordUsage } from '../store/usage.ts'
import type { Layer, Size } from '../types/editor.ts'
import { pushImage } from './document.ts'
import { clearSelection } from './selection.ts'

const REMOVE_BG_MODEL = 'lucataco/remove-bg'

export type RemoveBgScope = 'image' | 'selection'
export type RemoveBgDestination = 'main' | 'layer'

export interface RemoveBackgroundOptions {
  scope: RemoveBgScope
  destination: RemoveBgDestination
}

let controller: AbortController | null = null

export function cancelRemoveBackground() {
  controller?.abort()
}

function bitmapToCanvas(source: CanvasImageSource, size: Size): HTMLCanvasElement {
  const canvas = makeCanvas(size.width, size.height)
  context2d(canvas).drawImage(source, 0, 0)
  return canvas
}

/**
 * Remove o fundo da imagem inteira ou só da seleção, via Replicate.
 * O resultado pode substituir a imagem principal ou virar uma camada sobreposta.
 */
export async function removeBackground(options: RemoveBackgroundOptions): Promise<boolean> {
  const state = useEditor.getState()
  const entry = selectCurrentEntry(state)
  if (!entry) {
    notify('Abra ou gere uma imagem antes de remover o fundo.')
    return false
  }
  if (state.busy) return false
  if (options.scope === 'selection' && (!state.selection || !getMaskCanvas())) {
    notify('Faça uma seleção antes de remover o fundo só da região.', 'error')
    return false
  }

  controller = new AbortController()
  useEditor.setState({
    busy: {
      label: options.scope === 'selection' ? 'Removendo o fundo da seleção' : 'Removendo o fundo',
      startedAt: Date.now(),
    },
  })

  try {
    const base = await getBitmap(entry)
    const mask = getMaskCanvas()
    const region = state.selection
    const doc: Size = { width: entry.width, height: entry.height }

    const payload =
      options.scope === 'selection' && region && mask
        ? cropMaskedRegion(base, mask, region)
        : bitmapToCanvas(base, doc)

    const result = await requestRemoveBackground(encodeReference(payload, true), controller.signal)
    const usageRecord = recordUsage(REMOVE_BG_MODEL, 'rembg', result.usage)
    const cost = usageRecord.cost ?? undefined
    const cutout = await decodeImage(result.blob)

    try {
      if (options.destination === 'layer') {
        const layerBlob = await canvasToBlob(
          bitmapToCanvas(cutout, { width: cutout.width, height: cutout.height }),
          'image/png',
        )
        const layer: Layer = {
          id: crypto.randomUUID(),
          name: options.scope === 'selection' ? 'Recorte sem fundo' : 'Sem fundo',
          blob: layerBlob,
          width: cutout.width,
          height: cutout.height,
          x: 0,
          y: 0,
          visible: true,
          opacity: 1,
          locked: false,
        }
        if (options.scope === 'selection' && region) {
          layer.x = Math.round(region.x + (region.width - cutout.width) / 2)
          layer.y = Math.round(region.y + (region.height - cutout.height) / 2)
        }
        await pushImage(
          entry.blob,
          {
            kind: 'rembg',
            label: options.scope === 'selection' ? 'Remover fundo (seleção → camada)' : 'Remover fundo (camada)',
            model: REMOVE_BG_MODEL,
            cost,
          },
          { layers: [...cloneLayers(entry.layers), layer], activeLayerId: layer.id },
        )
        notify('Fundo removido. O recorte ficou em uma nova camada — arraste com a ferramenta Mão.', 'success')
      } else if (options.scope === 'selection' && region && mask) {
        const blob = await compositeCutoutOnBase(base, cutout, mask, region, doc)
        await pushImage(blob, {
          kind: 'rembg',
          label: 'Remover fundo (seleção)',
          model: REMOVE_BG_MODEL,
          cost,
        })
        clearSelection()
        notify('Fundo da seleção removido na imagem principal.', 'success')
      } else {
        let blob = result.blob
        if (cutout.width !== entry.width || cutout.height !== entry.height) {
          blob = await canvasToBlob(bitmapToCanvas(cutout, doc), 'image/png')
        } else if (!result.mediaType.includes('png')) {
          blob = await canvasToBlob(
            bitmapToCanvas(cutout, { width: cutout.width, height: cutout.height }),
            'image/png',
          )
        }
        await pushImage(
          blob,
          { kind: 'rembg', label: 'Remover fundo', model: REMOVE_BG_MODEL, cost },
          { activeLayerId: null },
        )
        notify('Fundo removido na imagem principal.', 'success')
      }
    } finally {
      cutout.close()
    }
    return true
  } catch (error) {
    const cancelled = error instanceof DOMException && error.name === 'AbortError'
    notify(describeApiError(error), cancelled ? 'info' : 'error')
    return false
  } finally {
    controller = null
    useEditor.setState({ busy: null })
  }
}
