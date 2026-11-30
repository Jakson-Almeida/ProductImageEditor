import express, { type NextFunction, type Request, type Response } from 'express'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { createOpenRouter, type OpenRouterOptions, type UpstreamResponse } from './openrouter.ts'
import { createReplicate, type ReplicateOptions } from './replicate.ts'

export interface AppOptions extends OpenRouterOptions {
  /** Pasta com o build do front-end (servida quando existe). */
  staticDir?: string
  /** Tempo máximo de uma geração, em milissegundos. */
  imageTimeoutMs?: number
  /** Validade do cache da lista de modelos, em milissegundos. */
  modelsCacheMs?: number
  /** Chave da Replicate (`REPLICATE_API_KEY`). */
  replicateApiKey?: string
  replicateBaseUrl?: string
  /** Tempo máximo da remoção de fundo, em milissegundos. */
  removeBgTimeoutMs?: number
}

/** Campos de `POST /api/v1/images` que o editor pode enviar. */
const IMAGE_REQUEST_FIELDS = [
  'model',
  'prompt',
  'n',
  'resolution',
  'aspect_ratio',
  'size',
  'quality',
  'output_format',
  'background',
  'output_compression',
  'seed',
  'input_references',
  'markup',
] as const

/** Folga acima do maior limite de modelo conhecido (20); o limite real é aplicado no editor. */
const MAX_REFERENCES = 32
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

interface CacheEntry {
  at: number
  body: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sendError(res: Response, status: number, message: string, code?: string) {
  res.status(status).json({ error: { message, code: code ?? status } })
}

function relay(res: Response, upstream: UpstreamResponse) {
  if (upstream.retryAfter) res.setHeader('Retry-After', upstream.retryAfter)
  if (upstream.status >= 400 && !isRecord(upstream.body)) {
    sendError(res, upstream.status, 'A OpenRouter respondeu com um erro sem detalhes.')
    return
  }
  res.status(upstream.status).json(upstream.body)
}

/** Recusa chamadas vindas de páginas de outros sites (protege os créditos da chave). */
function sameSiteOnly(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin
  if (!origin) return next()
  let hostname: string
  try {
    hostname = new URL(origin).hostname
  } catch {
    return sendError(res, 403, 'Origem não permitida.', 'forbidden_origin')
  }
  const requestHost = (req.headers.host ?? '').replace(/:\d+$/, '')
  if (LOCAL_HOSTS.has(hostname) || hostname === requestHost) return next()
  sendError(res, 403, 'Origem não permitida.', 'forbidden_origin')
}

export function validateImageRequest(body: unknown): { payload: Record<string, unknown> } | { error: string } {
  if (!isRecord(body)) return { error: 'Corpo da requisição inválido.' }
  if (typeof body.model !== 'string' || !body.model.trim()) return { error: 'Informe o modelo.' }
  if (typeof body.prompt !== 'string' || !body.prompt.trim()) return { error: 'Informe o prompt.' }
  if (body.input_references !== undefined) {
    if (!Array.isArray(body.input_references)) return { error: 'input_references deve ser uma lista.' }
    if (body.input_references.length > MAX_REFERENCES) {
      return { error: `São aceitas no máximo ${MAX_REFERENCES} imagens de referência.` }
    }
  }
  const payload: Record<string, unknown> = {}
  for (const field of IMAGE_REQUEST_FIELDS) {
    if (body[field] !== undefined && body[field] !== null) payload[field] = body[field]
  }
  // O editor sempre trabalha com a resposta completa, em base64.
  payload.response_format = 'b64_json'
  payload.stream = false
  return { payload }
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  )
}

export function createApp(options: AppOptions = {}) {
  const openrouter = createOpenRouter(options)
  const replicateOptions: ReplicateOptions = {
    apiKey: options.replicateApiKey,
    baseUrl: options.replicateBaseUrl,
    fetchImpl: options.fetchImpl,
  }
  const replicate = createReplicate(replicateOptions)
  const imageTimeoutMs = options.imageTimeoutMs ?? 600_000
  const removeBgTimeoutMs = options.removeBgTimeoutMs ?? 180_000
  const modelsCacheMs = options.modelsCacheMs ?? 5 * 60_000
  const cache = new Map<string, CacheEntry>()

  async function cachedGet(key: string, upstreamPath: string, refresh: boolean): Promise<UpstreamResponse> {
    const hit = cache.get(key)
    if (hit && !refresh && Date.now() - hit.at < modelsCacheMs) {
      return { status: 200, body: hit.body, retryAfter: null }
    }
    const upstream = await openrouter.get(upstreamPath)
    if (upstream.status === 200) cache.set(key, { at: Date.now(), body: upstream.body })
    return upstream
  }

  const app = express()
  app.disable('x-powered-by')
  app.use('/api', sameSiteOnly)
  app.use('/api', express.json({ limit: '50mb' }))

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      keyConfigured: openrouter.hasKey,
      replicateConfigured: replicate.hasKey,
    })
  })

  app.get('/api/models', async (req, res) => {
    relay(res, await cachedGet('models', '/images/models', req.query.refresh === '1'))
  })

  app.get('/api/models/:author/:slug/endpoints', async (req, res) => {
    const { author, slug } = req.params
    const id = `${encodeURIComponent(author)}/${encodeURIComponent(slug)}`
    relay(res, await cachedGet(`endpoints:${id}`, `/images/models/${id}/endpoints`, false))
  })

  const requireKey = (_req: Request, res: Response, next: NextFunction) => {
    if (openrouter.hasKey) return next()
    sendError(
      res,
      503,
      'Chave da OpenRouter não configurada. Defina OPEN_ROUTER_API_KEY no arquivo .env e reinicie o servidor.',
      'missing_api_key',
    )
  }

  app.get('/api/key', requireKey, async (_req, res) => {
    relay(res, await openrouter.get('/key'))
  })

  app.post('/api/images', requireKey, async (req, res) => {
    const checked = validateImageRequest(req.body)
    if ('error' in checked) return sendError(res, 400, checked.error, 'invalid_request')

    // Se o navegador desistir (botão Cancelar), a chamada à OpenRouter também é abortada.
    const abort = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) abort.abort()
    })
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(imageTimeoutMs)])

    let upstream: UpstreamResponse
    try {
      upstream = await openrouter.post('/images', checked.payload, signal)
    } catch (error) {
      if (abort.signal.aborted) return
      const timedOut = error instanceof Error && error.name === 'TimeoutError'
      return sendError(
        res,
        timedOut ? 504 : 502,
        timedOut
          ? 'A geração demorou demais e foi interrompida.'
          : 'Não foi possível falar com a OpenRouter. Confira sua conexão.',
        timedOut ? 'timeout' : 'upstream_unreachable',
      )
    }

    if (upstream.status === 200 && isRecord(upstream.body) && Array.isArray(upstream.body.data)) {
      for (const item of upstream.body.data) {
        if (!isRecord(item) || typeof item.url !== 'string' || item.b64_json) continue
        try {
          const file = await openrouter.download(item.url, signal)
          item.b64_json = file.base64
          if (!item.media_type && file.mediaType) item.media_type = file.mediaType
        } catch {
          // Mantém a URL; o cliente informa que não conseguiu obter a imagem.
        }
      }
    }
    relay(res, upstream)
  })

  const requireReplicate = (_req: Request, res: Response, next: NextFunction) => {
    if (replicate.hasKey) return next()
    sendError(
      res,
      503,
      'Chave da Replicate não configurada. Defina REPLICATE_API_KEY no arquivo .env e reinicie o servidor.',
      'missing_replicate_key',
    )
  }

  function handleReplicateError(res: Response, error: unknown, aborted: boolean, timedOutLabel: string) {
    if (aborted || isAbortError(error)) return
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    if (timedOut) {
      return sendError(res, 504, timedOutLabel, 'timeout')
    }
    const status = isRecord(error) && typeof error.status === 'number' ? error.status : 502
    const code = isRecord(error) && typeof error.code === 'string' ? error.code : 'replicate_error'
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Não foi possível falar com a Replicate. Confira sua conexão e a chave.'
    if (status === 401 || status === 403 || code === 'replicate_auth') {
      return sendError(res, 401, 'Chave da Replicate inválida. Confira REPLICATE_API_KEY no arquivo .env.', code)
    }
    sendError(res, status >= 400 && status < 600 ? status : 502, message, code)
  }

  app.post('/api/replicate/remove-bg', requireReplicate, async (req, res) => {
    const image = isRecord(req.body) ? req.body.image : undefined
    if (typeof image !== 'string' || !image.startsWith('data:image/')) {
      return sendError(res, 400, 'Envie a imagem como data URL (data:image/…).', 'invalid_request')
    }
    if (image.length > 40_000_000) {
      return sendError(res, 413, 'A imagem enviada é grande demais para remover o fundo.', 'payload_too_large')
    }

    const abort = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) abort.abort()
    })
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(removeBgTimeoutMs)])

    try {
      const result = await replicate.removeBackground(image, signal)
      res.json({
        data: [{ b64_json: result.base64, media_type: result.mediaType }],
        model: result.model,
        provider: 'replicate',
        usage: result.usage,
      })
    } catch (error) {
      handleReplicateError(
        res,
        error,
        abort.signal.aborted,
        'A remoção de fundo demorou demais e foi interrompida.',
      )
    }
  })

  app.post('/api/replicate/upscale', requireReplicate, async (req, res) => {
    const image = isRecord(req.body) ? req.body.image : undefined
    const scale = isRecord(req.body) ? Number(req.body.scale) : NaN
    const faceEnhance = isRecord(req.body) ? Boolean(req.body.face_enhance ?? req.body.faceEnhance) : false
    if (typeof image !== 'string' || !image.startsWith('data:image/')) {
      return sendError(res, 400, 'Envie a imagem como data URL (data:image/…).', 'invalid_request')
    }
    if (!Number.isFinite(scale) || scale < 1 || scale > 10) {
      return sendError(res, 400, 'Informe um fator de escala entre 1 e 10.', 'invalid_request')
    }
    if (image.length > 40_000_000) {
      return sendError(res, 413, 'A imagem enviada é grande demais para o upscale.', 'payload_too_large')
    }

    const abort = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) abort.abort()
    })
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(removeBgTimeoutMs)])

    try {
      const result = await replicate.upscale({ imageDataUrl: image, scale, faceEnhance }, signal)
      res.json({
        data: [{ b64_json: result.base64, media_type: result.mediaType }],
        model: result.model,
        provider: 'replicate',
        scale,
        usage: result.usage,
      })
    } catch (error) {
      handleReplicateError(res, error, abort.signal.aborted, 'O upscale demorou demais e foi interrompido.')
    }
  })

  app.use('/api', (_req, res) => {
    sendError(res, 404, 'Rota não encontrada.', 'not_found')
  })

  const indexFile = options.staticDir ? path.join(options.staticDir, 'index.html') : null
  if (options.staticDir && indexFile && existsSync(indexFile)) {
    app.use(express.static(options.staticDir))
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next()
      res.sendFile(indexFile)
    })
  }

  // Os quatro parâmetros identificam o tratador de erros para o Express.
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return
    const info = isRecord(error) ? error : {}
    if (info.type === 'entity.too.large') {
      return sendError(res, 413, 'As imagens enviadas passam de 50 MB no total. Remova algumas imagens de referência.', 'payload_too_large')
    }
    if (info.type === 'entity.parse.failed') {
      return sendError(res, 400, 'JSON inválido.', 'invalid_json')
    }
    console.error('[api] erro inesperado:', error instanceof Error ? error.message : error)
    sendError(res, 502, 'Não foi possível falar com a OpenRouter. Confira sua conexão.', 'upstream_unreachable')
  })

  return app
}
