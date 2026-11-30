import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp, validateImageRequest, type AppOptions } from './app.ts'
import type { FetchLike } from './openrouter.ts'

interface UpstreamCall {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
  signal: AbortSignal | undefined
}

type UpstreamHandler = (call: UpstreamCall) => Response | Promise<Response>

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

const servers: Server[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))))
})

/** Sobe o proxy em uma porta livre, com a OpenRouter substituída por `handler`. */
async function start(handler: UpstreamHandler, options: AppOptions = { apiKey: 'sk-or-teste' }) {
  const calls: UpstreamCall[] = []
  const fetchImpl: FetchLike = async (url, init) => {
    const call: UpstreamCall = {
      url,
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      signal: init?.signal ?? undefined,
    }
    calls.push(call)
    return handler(call)
  }
  const app = createApp({ baseUrl: 'https://upstream.test/api/v1', fetchImpl, ...options })
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  servers.push(server)
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  const request = async (path: string, init?: RequestInit) => {
    const response = await fetch(base + path, init)
    const text = await response.text()
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null }
  }
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  return { base, calls, request, post }
}

const IMAGE_OK = { data: [{ b64_json: 'iVBORw0KGgo=', media_type: 'image/png' }], usage: { cost: 0.018 } }

describe('GET /api/health', () => {
  it('informa que a chave está configurada sem revelar o valor', async () => {
    const { request, calls } = await start(() => json({}))
    const response = await request('/api/health')
    expect(response.body).toEqual({ ok: true, keyConfigured: true, replicateConfigured: false })
    expect(JSON.stringify(response.body)).not.toContain('sk-or')
    expect(calls).toHaveLength(0)
  })

  it('informa quando a chave está ausente ou em branco', async () => {
    for (const apiKey of [undefined, '', '   ']) {
      const { request } = await start(() => json({}), { apiKey })
      expect((await request('/api/health')).body.keyConfigured).toBe(false)
    }
  })
})

describe('GET /api/models', () => {
  it('repassa o catálogo de modelos de imagem', async () => {
    const { request, calls } = await start(() => json({ data: [{ id: 'a/b' }] }))
    const response = await request('/api/models')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ data: [{ id: 'a/b' }] })
    expect(calls[0].url).toBe('https://upstream.test/api/v1/images/models')
  })

  it('usa o cache nas chamadas seguintes e o ignora com refresh=1', async () => {
    const { request, calls } = await start(() => json({ data: [] }))
    await request('/api/models')
    await request('/api/models')
    expect(calls).toHaveLength(1)
    await request('/api/models?refresh=1')
    expect(calls).toHaveLength(2)
  })

  it('não guarda respostas de erro no cache', async () => {
    let failing = true
    const { request, calls } = await start(() => (failing ? json({ error: { message: 'fora do ar' } }, 503) : json({ data: [] })))
    expect((await request('/api/models')).status).toBe(503)
    failing = false
    expect((await request('/api/models')).status).toBe(200)
    expect(calls).toHaveLength(2)
  })

  it('funciona sem chave (o catálogo é público)', async () => {
    const { request, calls } = await start(() => json({ data: [] }), { apiKey: undefined })
    expect((await request('/api/models')).status).toBe(200)
    expect(calls[0].headers.Authorization).toBeUndefined()
  })

  it('responde 502 quando não consegue falar com a OpenRouter', async () => {
    const { request } = await start(() => {
      throw new TypeError('fetch failed')
    })
    const response = await request('/api/models')
    expect(response.status).toBe(502)
    expect(response.body.error.code).toBe('upstream_unreachable')
  })
})

describe('GET /api/models/:autor/:modelo/endpoints', () => {
  it('consulta os provedores do modelo e guarda em cache', async () => {
    const { request, calls } = await start(() => json({ id: 'x', endpoints: [{ provider_name: 'Seed' }] }))
    const response = await request('/api/models/bytedance-seed/seedream-5-0-flash/endpoints')
    await request('/api/models/bytedance-seed/seedream-5-0-flash/endpoints')
    expect(response.body.endpoints).toHaveLength(1)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://upstream.test/api/v1/images/models/bytedance-seed/seedream-5-0-flash/endpoints')
  })

  it('aceita variantes gratuitas com ":free" no id', async () => {
    const { request, calls } = await start(() => json({ endpoints: [] }))
    await request('/api/models/recraft/recraft-v4.1-flash-v2:free/endpoints')
    expect(calls[0].url).toContain('/images/models/recraft/recraft-v4.1-flash-v2%3Afree/endpoints')
  })
})

describe('POST /api/images', () => {
  it('envia a requisição à OpenRouter com a chave e devolve a imagem', async () => {
    const { post, calls } = await start(() => json(IMAGE_OK))
    const response = await post('/api/images', { model: 'a/b', prompt: 'um gato', aspect_ratio: '16:9' })
    expect(response.status).toBe(200)
    expect(response.body).toEqual(IMAGE_OK)
    expect(calls[0]).toMatchObject({ url: 'https://upstream.test/api/v1/images', method: 'POST' })
    expect(calls[0].headers.Authorization).toBe('Bearer sk-or-teste')
  })

  it('pede sempre a resposta completa em base64 e repassa só os campos conhecidos', async () => {
    const { post, calls } = await start(() => json(IMAGE_OK))
    await post('/api/images', {
      model: 'a/b',
      prompt: 'um gato',
      resolution: '2K',
      input_references: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }],
      stream: true,
      response_format: 'url',
      provider: { only: ['outro'] },
      campo_desconhecido: 1,
      seed: null,
    })
    expect(calls[0].body).toEqual({
      model: 'a/b',
      prompt: 'um gato',
      resolution: '2K',
      input_references: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }],
      response_format: 'b64_json',
      stream: false,
    })
  })

  it('recusa com 503 quando a chave não está configurada, sem chamar a OpenRouter', async () => {
    const { post, calls } = await start(() => json(IMAGE_OK), { apiKey: undefined })
    const response = await post('/api/images', { model: 'a/b', prompt: 'x' })
    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('missing_api_key')
    expect(calls).toHaveLength(0)
  })

  it('valida o corpo antes de gastar créditos', async () => {
    const { post, calls } = await start(() => json(IMAGE_OK))
    const cases: unknown[] = [
      {},
      { model: 'a/b' },
      { model: 'a/b', prompt: '   ' },
      { model: '', prompt: 'x' },
      { model: 'a/b', prompt: 'x', input_references: 'foto' },
      { model: 'a/b', prompt: 'x', input_references: new Array(33).fill({}) },
      [1, 2],
    ]
    for (const body of cases) {
      const response = await post('/api/images', body)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(response.body.error.code).toBe('invalid_request')
    }
    expect(calls).toHaveLength(0)
  })

  it('responde 400 a um JSON malformado', async () => {
    const { post } = await start(() => json(IMAGE_OK))
    const response = await post('/api/images', '{ quebrado')
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('invalid_json')
  })

  it('repassa os erros de cobrança com a origem do limite e o Retry-After', async () => {
    const error = {
      error: { message: 'In-flight budget exceeded', code: 402, metadata: { limit_source: 'openrouter_in_flight_budget' } },
    }
    const { post } = await start(() => json(error, 402, { 'Retry-After': '7' }))
    const response = await post('/api/images', { model: 'a/b', prompt: 'x' })
    expect(response.status).toBe(402)
    expect(response.body).toEqual(error)
    expect(response.headers.get('retry-after')).toBe('7')
  })

  it('devolve um erro em JSON quando a OpenRouter responde sem corpo', async () => {
    const { post } = await start(() => new Response('', { status: 502 }))
    const response = await post('/api/images', { model: 'a/b', prompt: 'x' })
    expect(response.status).toBe(502)
    expect(response.body.error.message).toBeTruthy()
  })

  it('baixa a imagem quando a OpenRouter devolve uma URL em vez de base64', async () => {
    const { post, calls } = await start((call) => {
      if (call.url.startsWith('https://storage.test/')) {
        return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/webp; charset=binary' } })
      }
      return json({ data: [{ url: 'https://storage.test/imagem' }] })
    })
    const response = await post('/api/images', { model: 'a/b', prompt: 'x' })
    expect(response.body.data[0]).toMatchObject({ b64_json: 'AQID', media_type: 'image/webp' })
    expect(calls).toHaveLength(2)
    // O download da imagem não leva a chave da API.
    expect(calls[1].headers.Authorization).toBeUndefined()
  })

  it('não baixa URLs que não sejam https', async () => {
    const { post, calls } = await start(() => json({ data: [{ url: 'http://interno.test/imagem' }] }))
    const response = await post('/api/images', { model: 'a/b', prompt: 'x' })
    expect(response.body.data[0].b64_json).toBeUndefined()
    expect(calls).toHaveLength(1)
  })

  /** Uma OpenRouter que nunca responde: só termina quando a requisição é abortada. */
  const hangUntilAborted: UpstreamHandler = (call) =>
    new Promise<Response>((_, reject) => {
      call.signal?.addEventListener('abort', () => reject(call.signal?.reason), { once: true })
    })

  it('interrompe a geração que passa do tempo limite', async () => {
    const { post, calls } = await start(hangUntilAborted, { apiKey: 'sk-or-teste', imageTimeoutMs: 30 })
    const response = await post('/api/images', { model: 'a/b', prompt: 'x' })
    expect(response.status).toBe(504)
    expect(response.body.error.code).toBe('timeout')
    expect(calls[0].signal?.aborted).toBe(true)
  })

  it('cancela a chamada à OpenRouter quando o navegador desiste (botão Cancelar)', async () => {
    const { base, calls } = await start(hangUntilAborted)
    const cancel = new AbortController()
    const pending = fetch(`${base}/api/images`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'a/b', prompt: 'x' }),
      signal: cancel.signal,
    }).catch((error: unknown) => error)

    await expect.poll(() => calls.length).toBe(1)
    expect(calls[0].signal?.aborted).toBe(false)
    cancel.abort()
    expect(await pending).toBeInstanceOf(DOMException)
    await expect.poll(() => calls[0].signal?.aborted).toBe(true)
  })
})

describe('GET /api/key', () => {
  it('repassa o uso e o limite da chave', async () => {
    const info = { data: { usage: 0.036, limit: 50, limit_remaining: 49.964 } }
    const { request, calls } = await start(() => json(info))
    expect((await request('/api/key')).body).toEqual(info)
    expect(calls[0].url).toBe('https://upstream.test/api/v1/key')
  })

  it('exige a chave', async () => {
    const { request } = await start(() => json({}), { apiKey: undefined })
    expect((await request('/api/key')).status).toBe(503)
  })
})

describe('proteções do servidor', () => {
  it('recusa chamadas vindas de páginas de outros sites', async () => {
    const { request, post, calls } = await start(() => json(IMAGE_OK))
    const blocked = await post('/api/images', { model: 'a/b', prompt: 'x' }, { Origin: 'https://site-malicioso.example' })
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('forbidden_origin')
    expect((await request('/api/health', { headers: { Origin: 'null' } })).status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it('aceita chamadas do próprio editor', async () => {
    const { request } = await start(() => json({}))
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:8787']) {
      expect((await request('/api/health', { headers: { Origin: origin } })).status).toBe(200)
    }
  })

  it('responde 404 em JSON para rotas desconhecidas', async () => {
    const { request } = await start(() => json({}))
    const response = await request('/api/nao-existe')
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('not_found')
  })
})

describe('validateImageRequest', () => {
  it('remove campos nulos e desconhecidos e força o formato da resposta', () => {
    const result = validateImageRequest({ model: 'a/b', prompt: 'x', quality: 'high', seed: null, extra: true })
    expect(result).toEqual({
      payload: { model: 'a/b', prompt: 'x', quality: 'high', response_format: 'b64_json', stream: false },
    })
  })

  it('aceita até 32 imagens de referência', () => {
    const references = new Array(32).fill({ type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } })
    expect(validateImageRequest({ model: 'a/b', prompt: 'x', input_references: references })).toHaveProperty('payload')
  })
})

describe('POST /api/replicate/remove-bg', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgo='

  it('exige a chave da Replicate', async () => {
    const { post } = await start(() => json({}), { apiKey: 'sk-or', replicateApiKey: undefined })
    const response = await post('/api/replicate/remove-bg', { image: tinyPng })
    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('missing_replicate_key')
  })

  it('valida a data URL', async () => {
    const { post } = await start(() => json({}), { apiKey: 'sk-or', replicateApiKey: 'r8_teste' })
    const response = await post('/api/replicate/remove-bg', { image: 'http://x/y.png' })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('invalid_request')
  })

  it('remove o fundo e devolve a imagem em base64', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47])
    const { post, calls } = await start(
      async (call) => {
        if (call.url.includes('/models/lucataco/remove-bg/predictions')) {
          return json({
            id: 'pred_1',
            status: 'succeeded',
            output: 'https://replicate.test/out.png',
            hardware: 'gpu-t4',
            metrics: { predict_time: 2 },
          })
        }
        if (call.url === 'https://replicate.test/out.png') {
          return new Response(pngBytes, { headers: { 'Content-Type': 'image/png' } })
        }
        return json({ error: 'unexpected' }, 500)
      },
      { apiKey: 'sk-or', replicateApiKey: 'r8_teste', replicateBaseUrl: 'https://replicate.test/v1' },
    )

    const response = await post('/api/replicate/remove-bg', { image: tinyPng })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      provider: 'replicate',
      model: 'lucataco/remove-bg',
      data: [{ b64_json: pngBytes.toString('base64'), media_type: 'image/png' }],
      usage: {
        provider: 'replicate',
        cost_estimated: true,
        predict_time: 2,
        hardware: 'gpu-t4',
        cost: 0.00045,
      },
    })
    expect(calls[0].headers.Authorization).toBe('Bearer r8_teste')
    expect(calls[0].headers.Prefer).toMatch(/^wait=/)
    expect(calls[0].body).toEqual({ input: { image: tinyPng } })
  })
})

describe('POST /api/replicate/upscale', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgo='

  it('valida o fator de escala', async () => {
    const { post } = await start(() => json({}), { apiKey: 'sk-or', replicateApiKey: 'r8_teste' })
    const response = await post('/api/replicate/upscale', { image: tinyPng, scale: 0 })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('invalid_request')
  })

  it('amplia a imagem e devolve o resultado em base64', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d])
    const { post, calls } = await start(
      async (call) => {
        if (call.url.includes('/models/nightmareai/real-esrgan/predictions')) {
          return json({
            id: 'pred_up',
            status: 'succeeded',
            output: 'https://replicate.test/up.png',
            metrics: { predict_time: 4 },
          })
        }
        if (call.url === 'https://replicate.test/up.png') {
          return new Response(pngBytes, { headers: { 'Content-Type': 'image/png' } })
        }
        return json({ error: 'unexpected' }, 500)
      },
      { apiKey: 'sk-or', replicateApiKey: 'r8_teste', replicateBaseUrl: 'https://replicate.test/v1' },
    )

    const response = await post('/api/replicate/upscale', {
      image: tinyPng,
      scale: 2,
      face_enhance: true,
    })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      provider: 'replicate',
      model: 'nightmareai/real-esrgan',
      scale: 2,
      data: [{ b64_json: pngBytes.toString('base64'), media_type: 'image/png' }],
      usage: {
        provider: 'replicate',
        cost_estimated: true,
        predict_time: 4,
        hardware: 'gpu-t4',
        cost: 0.0009,
      },
    })
    expect(calls[0].body).toEqual({
      input: { image: tinyPng, scale: 2, face_enhance: true },
    })
  })
})
