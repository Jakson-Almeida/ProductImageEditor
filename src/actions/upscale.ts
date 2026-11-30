import { describeApiError, requestUpscale } from '../lib/apiClient.ts'
import { canvasToBlob, context2d, decodeImage, encodeReference, getBitmap, makeCanvas } from '../lib/image.ts'
import { cloneLayers } from '../lib/layers.ts'
import {
  clampUpscaleScale,
  resolveUpscaleTarget,
  scaledSize,
  scaleLayerGeometry,
  upscaleBlockedReason,
} from '../lib/upscale.ts'
import { notify, selectCurrentEntry, useEditor } from '../store/editor.ts'
import { recordUsage } from '../store/usage.ts'
import type { Layer } from '../types/editor.ts'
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

async function blobFromUpscaleResult(result: { blob: Blob; mediaType: string }): Promise<Blob> {
  if (result.mediaType.includes('png')) return result.blob
  const bitmap = await decodeImage(result.blob)
  try {
    const canvas = makeCanvas(bitmap.width, bitmap.height)
    context2d(canvas).drawImage(bitmap, 0, 0)
    return canvasToBlob(canvas, 'image/png')
  } finally {
    bitmap.close()
  }
}

/**
 * Amplia a camada ativa ou, se a seleção for a imagem principal, só o fundo.
 * As demais camadas são preservadas (no upscale da principal, a geometria acompanha a escala).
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
  const target = resolveUpscaleTarget(entry, state.activeLayerId)
  const blocked = upscaleBlockedReason(target, scale)
  if (blocked) {
    notify(blocked, 'error')
    return false
  }

  const nextSize = scaledSize(target, scale)

  controller = new AbortController()
  useEditor.setState({
    busy: {
      label: `Ampliando ${target.label} para ${nextSize.width} × ${nextSize.height} px (${formatScale(scale)})`,
      startedAt: Date.now(),
    },
  })

  try {
    const source =
      target.kind === 'layer' ? await getBitmap(target.layer) : await getBitmap(entry)
    const canvas = makeCanvas(target.width, target.height)
    context2d(canvas).drawImage(source, 0, 0)
    const dataUrl = encodeReference(canvas, true)

    const result = await requestUpscale(
      { image: dataUrl, scale, faceEnhance: options.faceEnhance },
      controller.signal,
    )
    const usageRecord = recordUsage(UPSCALE_MODEL, 'upscale', result.usage)
    const cost = usageRecord.cost ?? undefined
    const blob = await blobFromUpscaleResult(result)
    const resultBitmap = await decodeImage(blob)
    const outWidth = resultBitmap.width
    const outHeight = resultBitmap.height
    resultBitmap.close()

    if (target.kind === 'layer') {
      const layers = cloneLayers(entry.layers).map((layer) =>
        layer.id === target.layer.id
          ? ({
              ...layer,
              blob,
              width: outWidth,
              height: outHeight,
            } satisfies Layer)
          : layer,
      )
      await pushImage(
        entry.blob,
        {
          kind: 'upscale',
          label: `Ampliar camada ${formatScale(scale)}`,
          model: UPSCALE_MODEL,
          cost,
        },
        {
          layers,
          activeLayerId: target.layer.id,
          baseVisible: entry.baseVisible !== false,
        },
      )
      notify(`Camada “${target.label}” ampliada para ${outWidth} × ${outHeight} px.`, 'success')
    } else {
      const layers = scaleLayerGeometry(entry.layers, scale)
      await pushImage(
        blob,
        {
          kind: 'upscale',
          label: `Ampliar ${formatScale(scale)}`,
          model: UPSCALE_MODEL,
          cost,
        },
        {
          layers: layers.length > 0 ? layers : 'clear',
          activeLayerId: null,
          baseVisible: entry.baseVisible !== false,
        },
      )
      clearSelection()
      notify(
        layers.length > 0
          ? `Imagem principal ampliada para ${outWidth} × ${outHeight} px. As outras camadas acompanharam a escala.`
          : `Imagem ampliada para ${outWidth} × ${outHeight} px.`,
        'success',
      )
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
