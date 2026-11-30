import type {
  HealthInfo,
  ImageModel,
  ImageRequestBody,
  ImageUsage,
  KeyInfo,
  ModelEndpoint,
} from '../types/openrouter.ts'
import { enumValues, referenceRange } from './models.ts'

export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly limitSource: string | undefined

  constructor(message: string, status: number, code?: string, limitSource?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.limitSource = limitSource
  }
}

/** Erros criados pelo próprio AI Studio, cuja mensagem já está pronta para a interface. */
const LOCAL_ERROR_CODES = new Set([
  'missing_api_key',
  'missing_replicate_key',
  'network',
  'empty_result',
  'upstream_unreachable',
  'timeout',
  'invalid_request',
  'payload_too_large',
  'replicate_auth',
  'replicate_error',
  'replicate_failed',
])

/** Mensagem em português para mostrar na interface. */
export function describeApiError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'AbortError') return 'Operação cancelada.'
  if (!(error instanceof ApiError)) {
    return error instanceof Error && error.message ? error.message : 'Ocorreu um erro inesperado.'
  }
  if (error.code && LOCAL_ERROR_CODES.has(error.code)) return error.message
  switch (error.status) {
    case 401:
      return error.code === 'replicate_auth'
        ? 'Chave da Replicate inválida. Confira REPLICATE_API_KEY no arquivo .env e reinicie o servidor.'
        : 'Chave da OpenRouter inválida. Confira OPEN_ROUTER_API_KEY no arquivo .env e reinicie o servidor.'
    case 402:
      return error.limitSource === 'openrouter_in_flight_budget'
        ? 'Há gerações demais em andamento para o seu limite de gastos. Aguarde alguns segundos e tente de novo.'
        : 'Créditos insuficientes na OpenRouter. Adicione créditos em openrouter.ai/credits.'
    case 403:
      return error.limitSource === 'openrouter_key_limit'
        ? 'O limite de gastos desta chave foi atingido. Aumente o limite da chave no painel da OpenRouter.'
        : `Requisição recusada pela OpenRouter: ${error.message}`
    case 413:
      return 'As imagens enviadas são grandes demais para este modelo.'
    case 429:
      return 'Muitas requisições em pouco tempo. Aguarde um instante e tente de novo.'
    case 502:
    case 504:
      return `A geração falhou no provedor e não foi cobrada. Tente de novo ou troque de modelo. (${error.message})`
    default:
      return error.message
  }
}

interface ErrorPayload {
  error?: {
    message?: string
    code?: string | number
    metadata?: { limit_source?: string }
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(
      'Não foi possível falar com o servidor local. Confira se "npm run dev" continua em execução.',
      0,
      'network',
    )
  }
  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    // Resposta sem JSON (por exemplo, o proxy do Vite sem o servidor de API no ar).
  }
  if (!response.ok) {
    const info = (payload as ErrorPayload | null)?.error
    if (!info && response.status >= 500) {
      throw new ApiError(
        'O servidor local da API não respondeu. Confira se "npm run dev" continua em execução.',
        response.status,
        'network',
      )
    }
    throw new ApiError(
      info?.message || `Erro ${response.status}`,
      response.status,
      info?.code === undefined ? undefined : String(info.code),
      info?.metadata?.limit_source,
    )
  }
  return payload as T
}

export function fetchHealth(): Promise<HealthInfo> {
  return call<HealthInfo>('/api/health')
}

export async function fetchModels(refresh = false): Promise<ImageModel[]> {
  const result = await call<{ data?: ImageModel[] }>(`/api/models${refresh ? '?refresh=1' : ''}`)
  return result.data ?? []
}

export async function fetchModelEndpoints(modelId: string): Promise<ModelEndpoint[]> {
  const path = modelId.split('/').map(encodeURIComponent).join('/')
  const result = await call<{ endpoints?: ModelEndpoint[] }>(`/api/models/${path}/endpoints`)
  return result.endpoints ?? []
}

export async function fetchKeyInfo(): Promise<KeyInfo> {
  const result = await call<{ data?: KeyInfo }>('/api/key')
  return result.data ?? {}
}

export interface ImageRequestInput {
  modelId: string
  /** Capacidades do modelo, quando conhecidas. Sem elas, só o essencial é enviado. */
  model?: ImageModel
  prompt: string
  /** Imagens de referência como data URLs. */
  references?: string[]
  aspectRatio?: string
  resolution?: string
  quality?: string
}

/** Monta o corpo da requisição enviando apenas os parâmetros que o modelo declara aceitar. */
export function buildImageRequest(input: ImageRequestInput): ImageRequestBody {
  const prompt = input.prompt.trim()
  if (!prompt) throw new Error('Escreva um prompt antes de gerar.')

  const body: ImageRequestBody = { model: input.modelId, prompt }
  const references = input.references ?? []
  const { model } = input

  if (model) {
    const range = referenceRange(model)
    if (references.length < range.min) {
      throw new Error('Este modelo só edita imagens: abra ou gere uma imagem antes de usá-lo.')
    }
    if (references.length > 0 && range.max === 0) {
      throw new Error('Este modelo não aceita imagens de referência. Escolha outro modelo para editar.')
    }
    const kept = references.slice(0, range.max)
    if (kept.length > 0) body.input_references = kept.map(toReference)
    if (input.aspectRatio && enumValues(model, 'aspect_ratio').includes(input.aspectRatio)) {
      body.aspect_ratio = input.aspectRatio
    }
    if (input.resolution && enumValues(model, 'resolution').includes(input.resolution)) {
      body.resolution = input.resolution
    }
    if (input.quality && input.quality !== 'auto' && enumValues(model, 'quality').includes(input.quality)) {
      body.quality = input.quality
    }
  } else if (references.length > 0) {
    body.input_references = references.map(toReference)
  }
  return body
}

function toReference(url: string) {
  return { type: 'image_url' as const, image_url: { url } }
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Identifica o formato pelos primeiros bytes, para quando a API não informa `media_type`. */
export function sniffMediaType(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif'
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp'
  return 'image/png'
}

export interface ImageResult {
  blob: Blob
  mediaType: string
  usage: ImageUsage
}

interface ImageResponse {
  data?: Array<{ b64_json?: string; url?: string; media_type?: string }>
  usage?: ImageUsage
}

export async function requestImage(body: ImageRequestBody, signal?: AbortSignal): Promise<ImageResult> {
  const result = await call<ImageResponse>('/api/images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const first = result.data?.find((item) => item.b64_json)
  if (!first?.b64_json) {
    throw new ApiError('O modelo respondeu sem nenhuma imagem. Tente reformular o prompt.', 502, 'empty_result')
  }
  const bytes = base64ToBytes(first.b64_json)
  const mediaType = first.media_type || sniffMediaType(bytes)
  return { blob: new Blob([bytes], { type: mediaType }), mediaType, usage: result.usage ?? {} }
}

/** Remove o fundo via Replicate (`lucataco/remove-bg`). `image` é uma data URL. */
export async function requestRemoveBackground(image: string, signal?: AbortSignal): Promise<ImageResult> {
  const result = await call<ImageResponse>('/api/replicate/remove-bg', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
    signal,
  })
  const first = result.data?.find((item) => item.b64_json)
  if (!first?.b64_json) {
    throw new ApiError('A remoção de fundo respondeu sem nenhuma imagem.', 502, 'empty_result')
  }
  const bytes = base64ToBytes(first.b64_json)
  const mediaType = first.media_type || sniffMediaType(bytes) || 'image/png'
  return { blob: new Blob([bytes], { type: mediaType }), mediaType, usage: result.usage ?? {} }
}

export interface UpscaleRequest {
  /** Data URL da imagem. */
  image: string
  /** Fator de escala (1–10). */
  scale: number
  /** Opcional: melhora rostos com GFPGAN. */
  faceEnhance?: boolean
}

/** Amplia a imagem via Replicate (`nightmareai/real-esrgan`). */
export async function requestUpscale(input: UpscaleRequest, signal?: AbortSignal): Promise<ImageResult> {
  const result = await call<ImageResponse>('/api/replicate/upscale', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image: input.image,
      scale: input.scale,
      face_enhance: Boolean(input.faceEnhance),
    }),
    signal,
  })
  const first = result.data?.find((item) => item.b64_json)
  if (!first?.b64_json) {
    throw new ApiError('O upscale respondeu sem nenhuma imagem.', 502, 'empty_result')
  }
  const bytes = base64ToBytes(first.b64_json)
  const mediaType = first.media_type || sniffMediaType(bytes) || 'image/png'
  return { blob: new Blob([bytes], { type: mediaType }), mediaType, usage: result.usage ?? {} }
}
