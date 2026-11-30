import { describeApiError, requestUpscale } from '../lib/apiClient.ts'
import { canvasToBlob, context2d, decodeImage, encodeReference, getBitmap, makeCanvas } from '../lib/image.ts'
import { flattenEntry } from '../lib/layers.ts'
import { clampUpscaleScale, scaledSize, upscaleBlockedReason } from '../lib/upscale.ts'
import { notify, selectCurrentEntry, useEditor } from '../store/editor.ts'
import { recordUsage } from '../store/usage.ts'
import { pushImage } from './document.ts'
import { clearSelection } from './selection.ts'

const UPSCALE_MODEL = 'nightmareai/real-esrgan'

export interface UpscaleOptions {
  scale: number
  faceEnhance?: boolean
}

let controller: AbortController | null = null

export function cancelUpscale() {
  controller?.abort()
}

function formatScale(scale: number): string {
  const text = Number.isInteger(scale) ? String(scale) : String(scale).replace('.', ',')
  return `${text}×`
}

/**
 * Amplia a imagem atual com Real-ESRGAN (Replicate).
 * Se houver camadas, elas são achatadas na imagem principal antes do upscale.
 */
export async function upscaleImage(options: UpscaleOptions): Promise<boolean> {
  const state = useEditor.getState()
  const entry = selectCurrentEntry(state)
  if (!entry) {
    notify('Abra ou gere uma imagem antes de ampliar.')
    return false
  }
  if (state.busy) return false

  const scale = clampUpscaleScale(options.scale)
  const blocked = upscaleBlockedReason(entry, scale)
  if (blocked) {
    notify(blocked, 'error')
    return false
  }

  const hasLayers = Boolean(entry.layers?.some((layer) => layer.visible))
  const target = scaledSize(entry, scale)

  controller = new AbortController()
  useEditor.setState({
    busy: {
      label: `Ampliando para ${target.width} × ${target.height} px (${formatScale(scale)})`,
      startedAt: Date.now(),
    },
  })

  try {
    let dataUrl: string
    if (hasLayers) {
      dataUrl = encodeReference(await flattenEntry(entry), true)
    } else {
      const base = await getBitmap(entry)
      const canvas = makeCanvas(entry.width, entry.height)
      context2d(canvas).drawImage(base, 0, 0)
      dataUrl = encodeReference(canvas, true)
    }

    const result = await requestUpscale(
      { image: dataUrl, scale, faceEnhance: options.faceEnhance },
      controller.signal,
    )
    const usageRecord = recordUsage(UPSCALE_MODEL, 'upscale', result.usage)
    const cost = usageRecord.cost ?? undefined

    let blob = result.blob
    if (!result.mediaType.includes('png')) {
      const bitmap = await decodeImage(result.blob)
      try {
        const canvas = makeCanvas(bitmap.width, bitmap.height)
        context2d(canvas).drawImage(bitmap, 0, 0)
        blob = await canvasToBlob(canvas, 'image/png')
      } finally {
        bitmap.close()
      }
    }

    await pushImage(
      blob,
      {
        kind: 'upscale',
        label: `Ampliar ${formatScale(scale)}`,
        model: UPSCALE_MODEL,
        cost,
      },
      { layers: 'clear', activeLayerId: null },
    )
    clearSelection()
    notify(
      hasLayers
        ? `Imagem ampliada para ${target.width} × ${target.height} px. As camadas foram mescladas antes do upscale.`
        : `Imagem ampliada para ${target.width} × ${target.height} px.`,
      'success',
    )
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
