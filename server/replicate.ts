import { estimateReplicateCost } from './replicatePricing.ts'

export const REPLICATE_BASE_URL = 'https://api.replicate.com/v1'

/** Modelo padrão para remover o fundo (PNG transparente). */
export const REMOVE_BG_MODEL = 'lucataco/remove-bg'

/** Upscaler clássico, rápido e com fator de escala configurável. */
export const UPSCALE_MODEL = 'nightmareai/real-esrgan'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface ReplicateOptions {
  apiKey?: string
  baseUrl?: string
  fetchImpl?: FetchLike
  /** Quanto tempo esperar a resposta síncrona, em segundos (cabeçalho Prefer: wait). */
  waitSeconds?: number
  /** Intervalo entre consultas quando a resposta ainda está em andamento. */
  pollIntervalMs?: number
}

export interface ReplicatePrediction {
  id?: string
  status?: string
  output?: unknown
  error?: string | null
  urls?: { get?: string; cancel?: string }
  hardware?: string
  metrics?: { predict_time?: number; total_time?: number }
}

/** Uso estimado a partir de predict_time × tarifa do hardware (a API não devolve USD). */
export interface ReplicateUsage {
  cost?: number
  predict_time?: number
  hardware?: string
  cost_estimated: true
  provider: 'replicate'
}

export interface ReplicateImageResult {
  /** Imagem em base64, sem o prefixo data:. */
  base64: string
  mediaType: string
  predictionId: string | undefined
  model: string
  usage: ReplicateUsage
}

export interface UpscaleInput {
  imageDataUrl: string
  scale: number
  faceEnhance?: boolean
}

export interface ReplicateClient {
  readonly hasKey: boolean
  removeBackground(imageDataUrl: string, signal?: AbortSignal): Promise<ReplicateImageResult>
  upscale(input: UpscaleInput, signal?: AbortSignal): Promise<ReplicateImageResult>
  cancel(predictionId: string): Promise<void>
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { detail: text.slice(0, 500) }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function predictionError(body: unknown, fallback: string): string {
  if (!isRecord(body)) return fallback
  if (typeof body.detail === 'string') return body.detail
  if (Array.isArray(body.detail) && body.detail[0] && isRecord(body.detail[0]) && typeof body.detail[0].msg === 'string') {
    return body.detail[0].msg
  }
  if (typeof body.error === 'string') return body.error
  if (isRecord(body.error) && typeof body.error.message === 'string') return body.error.message
  return fallback
}

function firstOutputUrl(output: unknown): string | null {
  if (typeof output === 'string' && /^https?:\/\//i.test(output)) return output
  if (Array.isArray(output)) {
    for (const item of output) {
      const found = firstOutputUrl(item)
      if (found) return found
    }
  }
  if (isRecord(output) && typeof output.url === 'string') return output.url
  return null
}

export function createReplicate(options: ReplicateOptions = {}): ReplicateClient {
  const baseUrl = (options.baseUrl ?? REPLICATE_BASE_URL).replace(/\/+$/, '')
  const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init))
  const apiKey = options.apiKey?.trim() || undefined
  // A API da Replicate aceita Prefer: wait entre 1 e 60 segundos.
  const waitSeconds = Math.min(60, Math.max(1, options.waitSeconds ?? 60))
  const pollIntervalMs = options.pollIntervalMs ?? 1_000

  function headers(extra?: Record<string, string>): Record<string, string> {
    return {
      Accept: 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...extra,
    }
  }

  async function download(url: string, signal?: AbortSignal): Promise<{ base64: string; mediaType: string }> {
    if (!/^https:\/\//i.test(url)) throw new Error('URL de imagem inválida')
    const response = await fetchImpl(url, { signal })
    if (!response.ok) throw new Error(`Falha ao baixar o resultado (${response.status})`)
    const bytes = Buffer.from(await response.arrayBuffer())
    return {
      base64: bytes.toString('base64'),
      mediaType: response.headers.get('content-type')?.split(';')[0]?.trim() || 'image/png',
    }
  }

  async function latestVersion(model: string, signal?: AbortSignal): Promise<string> {
    const response = await fetchImpl(`${baseUrl}/models/${model}`, {
      method: 'GET',
      headers: headers(),
      signal,
    })
    const body = await readJson(response)
    if (!response.ok) {
      throw Object.assign(new Error(predictionError(body, 'Não foi possível obter o modelo na Replicate.')), {
        status: response.status,
        body,
      })
    }
    const version =
      (isRecord(body) && isRecord(body.latest_version) && typeof body.latest_version.id === 'string'
        ? body.latest_version.id
        : null) || (isRecord(body) && typeof body.version === 'string' ? body.version : null)
    if (!version) throw new Error(`A Replicate não informou a versão do modelo ${model}.`)
    return version
  }

  async function createPrediction(
    model: string,
    input: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Response> {
    const onModel = await fetchImpl(`${baseUrl}/models/${model}/predictions`, {
      method: 'POST',
      headers: headers({
        'Content-Type': 'application/json',
        Prefer: `wait=${waitSeconds}`,
      }),
      body: JSON.stringify({ input }),
      signal,
    })
    if (onModel.status !== 404 && onModel.status !== 405) return onModel
    const version = await latestVersion(model, signal)
    return fetchImpl(`${baseUrl}/predictions`, {
      method: 'POST',
      headers: headers({
        'Content-Type': 'application/json',
        Prefer: `wait=${waitSeconds}`,
      }),
      body: JSON.stringify({ version, input }),
      signal,
    })
  }

  async function poll(prediction: ReplicatePrediction, signal?: AbortSignal): Promise<ReplicatePrediction> {
    const getUrl = prediction.urls?.get
    if (!getUrl) return prediction
    let current = prediction
    while (current.status === 'starting' || current.status === 'processing') {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, pollIntervalMs)
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer)
            reject(signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'))
          },
          { once: true },
        )
      })
      const response = await fetchImpl(getUrl, { method: 'GET', headers: headers(), signal })
      const body = await readJson(response)
      if (!response.ok) {
        throw Object.assign(new Error(predictionError(body, 'Falha ao consultar a predição na Replicate.')), {
          status: response.status,
          body,
        })
      }
      current = body as ReplicatePrediction
    }
    return current
  }

  async function runImageModel(
    model: string,
    input: Record<string, unknown>,
    label: string,
    signal?: AbortSignal,
  ): Promise<ReplicateImageResult> {
    if (!apiKey) {
      throw Object.assign(new Error('Chave da Replicate não configurada.'), {
        status: 503,
        code: 'missing_replicate_key',
      })
    }
    const image = input.image
    if (typeof image !== 'string' || !image.startsWith('data:image/')) {
      throw Object.assign(new Error('Envie a imagem como data URL.'), { status: 400, code: 'invalid_request' })
    }

    const response = await createPrediction(model, input, signal)
    let body = (await readJson(response)) as ReplicatePrediction
    if (!response.ok && response.status !== 202) {
      throw Object.assign(new Error(predictionError(body, `${label} falhou na Replicate.`)), {
        status: response.status,
        body,
        code: response.status === 401 || response.status === 403 ? 'replicate_auth' : 'replicate_error',
      })
    }

    if (body.status === 'starting' || body.status === 'processing') {
      body = await poll(body, signal)
    }

    if (body.status === 'canceled' || signal?.aborted) {
      throw Object.assign(new DOMException('Aborted', 'AbortError'), { status: 499 })
    }
    if (body.status === 'failed') {
      throw Object.assign(new Error(body.error || `${label} falhou na Replicate.`), {
        status: 502,
        code: 'replicate_failed',
      })
    }

    const url = firstOutputUrl(body.output)
    if (!url) {
      throw Object.assign(new Error('A Replicate respondeu sem a imagem resultante.'), {
        status: 502,
        code: 'empty_result',
      })
    }
    const file = await download(url, signal)
    const predictTime =
      isRecord(body.metrics) && typeof body.metrics.predict_time === 'number'
        ? body.metrics.predict_time
        : null
    const hardware = typeof body.hardware === 'string' ? body.hardware : null
    const estimate = estimateReplicateCost({
      predictTimeSec: predictTime,
      hardware,
      model,
    })
    const usage: ReplicateUsage = {
      cost_estimated: true,
      provider: 'replicate',
      ...(estimate.predictTime != null ? { predict_time: estimate.predictTime } : {}),
      ...(estimate.hardware ? { hardware: estimate.hardware } : {}),
      ...(estimate.cost != null ? { cost: estimate.cost } : {}),
    }
    return {
      base64: file.base64,
      mediaType: file.mediaType || 'image/png',
      predictionId: body.id,
      model,
      usage,
    }
  }

  return {
    hasKey: Boolean(apiKey),

    async cancel(predictionId: string) {
      if (!apiKey || !predictionId) return
      await fetchImpl(`${baseUrl}/predictions/${encodeURIComponent(predictionId)}/cancel`, {
        method: 'POST',
        headers: headers(),
      }).catch(() => undefined)
    },

    removeBackground(imageDataUrl: string, signal?: AbortSignal) {
      return runImageModel(REMOVE_BG_MODEL, { image: imageDataUrl }, 'A remoção de fundo', signal)
    },

    upscale(input: UpscaleInput, signal?: AbortSignal) {
      const scale = Number(input.scale)
      if (!Number.isFinite(scale) || scale < 1 || scale > 10) {
        throw Object.assign(new Error('O fator de escala deve estar entre 1 e 10.'), {
          status: 400,
          code: 'invalid_request',
        })
      }
      return runImageModel(
        UPSCALE_MODEL,
        {
          image: input.imageDataUrl,
          scale,
          face_enhance: Boolean(input.faceEnhance),
        },
        'O upscale',
        signal,
      )
    },
  }
}
