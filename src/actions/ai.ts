import { buildImageRequest, describeApiError, requestImage, type ImageResult } from '../lib/apiClient.ts'
import { closestAspectRatio } from '../lib/aspectRatio.ts'
import { blendWithMask } from '../lib/composite.ts'
import {
  canvasToBlob,
  context2d,
  decodeImage,
  drawScaled,
  encodeReference,
  fitWithin,
  getBitmap,
  hasTransparency,
  makeCanvas,
} from '../lib/image.ts'
import { featherInside } from '../lib/mask.ts'
import { effectiveAspect } from '../lib/modelOptions.ts'
import { enumValues, pickResolution, shortModelName } from '../lib/models.ts'
import { buildEditPrompt, buildGeneratePrompt, buildRegionPrompt } from '../lib/prompts.ts'
import { describeReferenceLimit, referenceSlots, type AiMode } from '../lib/references.ts'
import { getMaskCanvas, readMaskAlpha } from '../lib/selection.ts'
import { cloneLayers } from '../lib/layers.ts'
import { notify, selectCurrentEntry, useEditor } from '../store/editor.ts'
import { findModel } from '../store/models.ts'
import type { ReferenceImage } from '../store/references.ts'
import { useSettings } from '../store/settings.ts'
import { recordUsage, type UsageOperation } from '../store/usage.ts'
import type { Layer, Size } from '../types/editor.ts'
import type { ImageModel, ImageRequestBody } from '../types/openrouter.ts'
import { pushImage } from './document.ts'

/** Destino de uma geração com documento aberto. */
export type GenerateDestination = 'main' | 'layer'

export interface GenerateImageOptions {
  /** Com documento aberto: nova imagem principal ou camada sobreposta. */
  destination?: GenerateDestination
}

/** Lado maior, em pixels, das imagens de referência enviadas aos modelos. */
export const MAX_REFERENCE_SIDE = 2048
const GUIDE_COLOR = '#ff00ff'
const GUIDE_OPACITY = 0.5

let controller: AbortController | null = null

export function cancelGeneration() {
  controller?.abort()
}

function modelLabel(modelId: string, model: ImageModel | undefined): string {
  return model ? shortModelName(model) : modelId
}

/** Confere o limite do modelo antes de gastar uma chamada. */
function fitsModel(references: readonly ReferenceImage[], model: ImageModel | undefined, name: string, mode: AiMode) {
  const slots = referenceSlots(model, mode)
  if (references.length <= slots.available) return true
  notify(`${describeReferenceLimit(name, slots, mode)} Remova algumas imagens de referência.`, 'error')
  return false
}

function shorten(text: string, max = 48): string {
  const clean = text.trim().replace(/\s+/g, ' ')
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

/** Faixa de resolução a pedir: a escolhida nas opções ou, no automático, a que cobre `longSide`. */
function resolveResolution(model: ImageModel | undefined, longSide: number): string | undefined {
  const { resolution } = useSettings.getState()
  if (resolution !== 'auto' && enumValues(model, 'resolution').includes(resolution)) return resolution
  return pickResolution(model, longSide)
}

/** Cópia da imagem com a região selecionada destacada em magenta, para o modelo localizar a área. */
function buildGuide(base: HTMLCanvasElement, mask: HTMLCanvasElement): HTMLCanvasElement {
  const highlight = makeCanvas(base.width, base.height)
  const highlightContext = context2d(highlight)
  highlightContext.drawImage(mask, 0, 0, base.width, base.height)
  highlightContext.globalCompositeOperation = 'source-in'
  highlightContext.fillStyle = GUIDE_COLOR
  highlightContext.fillRect(0, 0, base.width, base.height)

  const guide = makeCanvas(base.width, base.height)
  const context = context2d(guide)
  context.drawImage(base, 0, 0)
  context.globalAlpha = GUIDE_OPACITY
  context.drawImage(highlight, 0, 0)
  return guide
}

function readPixels(source: CanvasImageSource, size: Size): ImageData {
  const canvas = makeCanvas(size.width, size.height)
  const context = context2d(canvas, true)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, size.width, size.height)
  return context.getImageData(0, 0, size.width, size.height)
}

/** Recompõe o resultado sobre a imagem original, só dentro da máscara. */
async function compositeRegion(
  base: ImageBitmap,
  edited: ImageBitmap,
  maskAlpha: Uint8ClampedArray,
  doc: Size,
): Promise<Blob> {
  const basePixels = readPixels(base, doc)
  const editedPixels = readPixels(edited, doc)
  const weights = featherInside(maskAlpha, doc.width, doc.height, useSettings.getState().feather)
  const blended = blendWithMask(basePixels.data, editedPixels.data, weights)
  const canvas = makeCanvas(doc.width, doc.height)
  context2d(canvas).putImageData(new ImageData(blended, doc.width, doc.height), 0, 0)
  return canvasToBlob(canvas, 'image/png')
}

/** Envolve uma geração: marca o editor como ocupado, permite cancelar e traduz os erros. */
async function withGeneration(
  label: string,
  modelId: string,
  operation: UsageOperation,
  body: () => ImageRequestBody,
  finish: (result: ImageResult, cost: number | undefined) => Promise<void>,
): Promise<boolean> {
  if (useEditor.getState().busy) return false
  controller = new AbortController()
  useEditor.setState({ busy: { label, startedAt: Date.now() } })
  try {
    const result = await requestImage(body(), controller.signal)
    const record = recordUsage(modelId, operation, result.usage)
    await finish(result, record.cost ?? undefined)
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

/**
 * Gera uma imagem nova a partir do texto, com o modelo e as opções escolhidos para geração.
 * As `references` do usuário vão junto, na ordem em que aparecem no painel.
 * Com documento aberto, `destination: 'layer'` acrescenta o resultado como camada.
 */
export async function generateImage(
  prompt: string,
  references: readonly ReferenceImage[] = [],
  options: GenerateImageOptions = {},
): Promise<boolean> {
  const settings = useSettings.getState()
  const modelId = settings.generateModel
  const model = findModel(modelId)
  const aspectRatio = effectiveAspect(model, settings.generateAspect)
  const name = modelLabel(modelId, model)
  const current = selectCurrentEntry(useEditor.getState())
  const asLayer = options.destination === 'layer' && Boolean(current)
  if (!fitsModel(references, model, name, 'generate')) return false
  return withGeneration(
    asLayer ? `Gerando camada com ${name}` : `Gerando com ${name}`,
    modelId,
    'generate',
    () =>
      buildImageRequest({
        modelId,
        model,
        prompt: buildGeneratePrompt(prompt, references.length),
        references: references.map((item) => item.dataUrl),
        aspectRatio,
        resolution: resolveResolution(model, asLayer ? Math.max(current!.width, current!.height) : 1024),
        quality: settings.quality,
      }),
    async (result, cost) => {
      if (asLayer && current) {
        const bitmap = await decodeImage(result.blob)
        try {
          let blob = result.blob
          if (!result.mediaType.includes('png')) {
            blob = await canvasToBlob(drawScaled(bitmap, bitmap.width, bitmap.height), 'image/png')
          }
          const layer: Layer = {
            id: crypto.randomUUID(),
            name: shorten(prompt, 32) || 'Gerada por IA',
            blob,
            width: bitmap.width,
            height: bitmap.height,
            x: Math.round((current.width - bitmap.width) / 2),
            y: Math.round((current.height - bitmap.height) / 2),
            visible: true,
            opacity: 1,
            locked: false,
          }
          await pushImage(
            current.blob,
            {
              kind: 'generate',
              label: `Gerar camada: ${shorten(prompt)}`,
              prompt,
              model: modelId,
              cost,
            },
            {
              layers: [...cloneLayers(current.layers), layer],
              activeLayerId: layer.id,
              baseVisible: current.baseVisible !== false,
            },
          )
          notify('Imagem gerada em uma nova camada — arraste com a ferramenta Mão.', 'success')
        } finally {
          bitmap.close()
        }
        return
      }

      await pushImage(result.blob, {
        kind: 'generate',
        label: `Gerar: ${shorten(prompt)}`,
        prompt,
        model: modelId,
        cost,
      })
    },
  )
}

/**
 * Edita a imagem atual: só a região selecionada, se houver seleção, ou a imagem inteira.
 * As `references` do usuário vão depois da imagem aberta (e da guia, na edição de região).
 */
export async function editImage(prompt: string, references: readonly ReferenceImage[] = []): Promise<boolean> {
  const state = useEditor.getState()
  const entry = selectCurrentEntry(state)
  if (!entry) return false
  const settings = useSettings.getState()
  const modelId = settings.editModel
  const model = findModel(modelId)
  const doc: Size = { width: entry.width, height: entry.height }
  const region = state.selection
  const mask = getMaskCanvas()
  // A máscara é copiada agora: a seleção pode mudar enquanto a geração está em andamento.
  const maskAlpha = region && mask ? readMaskAlpha() : null
  const name = modelLabel(modelId, model)
  const mode: AiMode = region ? 'region' : 'edit'
  if (!fitsModel(references, model, name, mode)) return false
  const slots = referenceSlots(model, mode)

  let base: ImageBitmap
  try {
    base = await getBitmap(entry)
  } catch (error) {
    notify(describeApiError(error), 'error')
    return false
  }

  const buildBody = () => {
    const referenceSize = fitWithin(doc, MAX_REFERENCE_SIDE)
    const reference = drawScaled(base, referenceSize.width, referenceSize.height)
    const keepAlpha = hasTransparency(reference)
    const images = [encodeReference(reference, keepAlpha)]
    let fullPrompt = buildEditPrompt(prompt, references.length)
    if (region && mask && maskAlpha) {
      if (slots.guide) images.push(encodeReference(buildGuide(reference, mask), false))
      fullPrompt = buildRegionPrompt(prompt, region, doc, slots.guide, references.length)
    }
    images.push(...references.map((item) => item.dataUrl))
    return buildImageRequest({
      modelId,
      model,
      prompt: fullPrompt,
      references: images,
      aspectRatio: closestAspectRatio(doc.width, doc.height, enumValues(model, 'aspect_ratio')) ?? undefined,
      resolution: resolveResolution(model, Math.max(doc.width, doc.height)),
      quality: settings.quality,
    })
  }

  return withGeneration(
    region ? `Editando a região com ${name}` : `Editando a imagem com ${name}`,
    modelId,
    region ? 'region' : 'edit',
    buildBody,
    async (result, cost) => {
      const edited = await decodeImage(result.blob)
      try {
        let blob: Blob
        if (region && maskAlpha) {
          // Busca de novo: numa geração longa o bitmap original pode ter saído do cache.
          blob = await compositeRegion(await getBitmap(entry), edited, maskAlpha, doc)
        } else {
          const sameShape = Math.abs(edited.width / edited.height - doc.width / doc.height) < 0.01
          const sameSize = edited.width === doc.width && edited.height === doc.height
          if (sameSize || !sameShape) {
            // Proporção diferente: esticar deformaria a imagem, então o documento assume o novo tamanho.
            blob = result.blob
            if (!sameShape) {
              notify(`O modelo devolveu a imagem em ${edited.width} × ${edited.height} px; o documento mudou de tamanho.`)
            }
          } else {
            blob = await canvasToBlob(drawScaled(edited, doc.width, doc.height), 'image/png')
          }
        }
        await pushImage(blob, {
          kind: region ? 'region' : 'edit',
          label: `${region ? 'Editar região' : 'Editar'}: ${shorten(prompt)}`,
          prompt,
          model: modelId,
          cost,
        })
      } finally {
        edited.close()
      }
    },
  )
}
