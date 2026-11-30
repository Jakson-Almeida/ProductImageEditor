export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface OpenRouterOptions {
  apiKey?: string
  baseUrl?: string
  fetchImpl?: FetchLike
}

export interface UpstreamResponse {
  status: number
  body: unknown
  retryAfter: string | null
}

export interface OpenRouterClient {
  readonly hasKey: boolean
  get(path: string, signal?: AbortSignal): Promise<UpstreamResponse>
  post(path: string, payload: unknown, signal?: AbortSignal): Promise<UpstreamResponse>
  /** Baixa uma imagem hospedada (URL assinada) e devolve em base64. */
  download(url: string, signal?: AbortSignal): Promise<{ base64: string; mediaType: string | null }>
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { error: { message: text.slice(0, 500) } }
  }
}

export function createOpenRouter(options: OpenRouterOptions = {}): OpenRouterClient {
  const baseUrl = (options.baseUrl ?? OPENROUTER_BASE_URL).replace(/\/+$/, '')
  const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init))
  const apiKey = options.apiKey?.trim() || undefined

  function headers(extra?: Record<string, string>): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Title': 'AI Studio',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...extra,
    }
  }

  async function send(path: string, init: RequestInit): Promise<UpstreamResponse> {
    const response = await fetchImpl(`${baseUrl}${path}`, init)
    return {
      status: response.status,
      body: await readBody(response),
      retryAfter: response.headers.get('retry-after'),
    }
  }

  return {
    hasKey: Boolean(apiKey),
    get: (path, signal) => send(path, { method: 'GET', headers: headers(), signal }),
    post: (path, payload, signal) =>
      send(path, {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
        signal,
      }),
    async download(url, signal) {
      if (!/^https:\/\//i.test(url)) throw new Error('URL de imagem inválida')
      const response = await fetchImpl(url, { signal })
      if (!response.ok) throw new Error(`Falha ao baixar a imagem (${response.status})`)
      const bytes = Buffer.from(await response.arrayBuffer())
      return {
        base64: bytes.toString('base64'),
        mediaType: response.headers.get('content-type')?.split(';')[0]?.trim() || null,
      }
    },
  }
}
