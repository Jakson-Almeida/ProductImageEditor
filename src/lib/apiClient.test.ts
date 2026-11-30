import { afterEach, describe, expect, it, vi } from 'vitest'
import { DATA_URL, editOnly, gptImage, nanoBanana, singleReference, textOnly } from '../test/fixtures.ts'
import {
  ApiError,
  base64ToBytes,
  buildImageRequest,
  describeApiError,
  fetchKeyInfo,
  fetchModelEndpoints,
  fetchModels,
  requestImage,
  sniffMediaType,
} from './apiClient.ts'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init))
  vi.stubGlobal('fetch', mock)
  return mock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('buildImageRequest', () => {
  it('gera do zero só com modelo e prompt quando nada mais é pedido', () => {
    expect(buildImageRequest({ modelId: nanoBanana.id, model: nanoBanana, prompt: '  um gato  ' })).toEqual({
      model: nanoBanana.id,
      prompt: 'um gato',
    })
  })

  it('envia proporção, resolução e qualidade apenas quando o modelo aceita o valor', () => {
    const body = buildImageRequest({
      modelId: nanoBanana.id,
      model: nanoBanana,
      prompt: 'paisagem',
      aspectRatio: '16:9',
      resolution: '2K',
      quality: 'high',
    })
    // O Nano Banana não tem controle de qualidade.
    expect(body).toEqual({ model: nanoBanana.id, prompt: 'paisagem', aspect_ratio: '16:9', resolution: '2K' })
  })

  it('descarta valores que o modelo não lista', () => {
    const body = buildImageRequest({
      modelId: gptImage.id,
      model: gptImage,
      prompt: 'retrato',
      aspectRatio: '21:9',
      resolution: '4K',
      quality: 'high',
    })
    expect(body).toEqual({ model: gptImage.id, prompt: 'retrato', quality: 'high' })
  })

  it('qualidade automática não é enviada', () => {
    const body = buildImageRequest({ modelId: gptImage.id, model: gptImage, prompt: 'x', quality: 'auto' })
    expect(body).not.toHaveProperty('quality')
  })

  it('aceita a proporção "auto" quando o modelo a oferece', () => {
    const body = buildImageRequest({ modelId: gptImage.id, model: gptImage, prompt: 'x', aspectRatio: 'auto' })
    expect(body.aspect_ratio).toBe('auto')
  })

  it('envia as imagens de referência no formato da API', () => {
    const body = buildImageRequest({
      modelId: nanoBanana.id,
      model: nanoBanana,
      prompt: 'trocar o céu',
      references: [DATA_URL, `${DATA_URL}BBBB`],
    })
    expect(body.input_references).toEqual([
      { type: 'image_url', image_url: { url: DATA_URL } },
      { type: 'image_url', image_url: { url: `${DATA_URL}BBBB` } },
    ])
  })

  it('corta as referências que passam do máximo do modelo', () => {
    const body = buildImageRequest({
      modelId: singleReference.id,
      model: singleReference,
      prompt: 'x',
      references: [DATA_URL, `${DATA_URL}guia`],
    })
    expect(body.input_references).toHaveLength(1)
    expect(body.input_references?.[0].image_url.url).toBe(DATA_URL)
  })

  it('recusa editar com um modelo que não aceita imagens', () => {
    expect(() =>
      buildImageRequest({ modelId: textOnly.id, model: textOnly, prompt: 'x', references: [DATA_URL] }),
    ).toThrow(/não aceita imagens de referência/)
  })

  it('recusa gerar do zero com um modelo que só edita', () => {
    expect(() => buildImageRequest({ modelId: editOnly.id, model: editOnly, prompt: 'x' })).toThrow(/só edita/)
  })

  it('exige um prompt', () => {
    expect(() => buildImageRequest({ modelId: nanoBanana.id, model: nanoBanana, prompt: '   ' })).toThrow(/prompt/)
  })

  it('sem conhecer o modelo, envia só o essencial', () => {
    const body = buildImageRequest({
      modelId: 'fornecedor/modelo-novo',
      prompt: 'x',
      references: [DATA_URL],
      aspectRatio: '16:9',
      resolution: '2K',
      quality: 'high',
    })
    expect(body).toEqual({
      model: 'fornecedor/modelo-novo',
      prompt: 'x',
      input_references: [{ type: 'image_url', image_url: { url: DATA_URL } }],
    })
  })
})

describe('requestImage', () => {
  const PNG_BASE64 = 'iVBORw0KGgo='

  it('envia o corpo em JSON e devolve a imagem com o uso', async () => {
    const fetchMock = mockFetch(() =>
      jsonResponse({
        data: [{ b64_json: PNG_BASE64, media_type: 'image/png' }],
        usage: { prompt_tokens: 12, completion_tokens: 4000, total_tokens: 4012, cost: 0.04 },
      }),
    )
    const body = { model: 'a/b', prompt: 'um gato' }
    const result = await requestImage(body)

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/images')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual(body)
    expect(result.mediaType).toBe('image/png')
    expect(result.blob.type).toBe('image/png')
    expect(result.blob.size).toBe(8)
    expect(result.usage.cost).toBe(0.04)
  })

  it('descobre o formato pelos bytes quando a API não informa', async () => {
    mockFetch(() => jsonResponse({ data: [{ b64_json: '/9j/4AAQ' }] }))
    const result = await requestImage({ model: 'a/b', prompt: 'x' })
    expect(result.mediaType).toBe('image/jpeg')
    expect(result.usage).toEqual({})
  })

  it('falha quando a resposta não traz imagem', async () => {
    mockFetch(() => jsonResponse({ data: [] }))
    await expect(requestImage({ model: 'a/b', prompt: 'x' })).rejects.toMatchObject({ code: 'empty_result' })
  })

  it('transforma o erro da API em ApiError com a origem do limite', async () => {
    mockFetch(() =>
      jsonResponse(
        { error: { message: 'Insufficient credits', code: 402, metadata: { limit_source: 'openrouter_credits' } } },
        402,
      ),
    )
    const error = await requestImage({ model: 'a/b', prompt: 'x' }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 402, code: '402', limitSource: 'openrouter_credits' })
  })

  it('explica quando o servidor local está fora do ar', async () => {
    mockFetch(() => {
      throw new TypeError('Failed to fetch')
    })
    const error = await requestImage({ model: 'a/b', prompt: 'x' }).catch((caught: unknown) => caught)
    expect(error).toMatchObject({ code: 'network' })
    expect(describeApiError(error)).toMatch(/servidor local/)
  })

  it('trata resposta 5xx sem JSON como servidor local indisponível', async () => {
    mockFetch(() => new Response('', { status: 502 }))
    await expect(requestImage({ model: 'a/b', prompt: 'x' })).rejects.toMatchObject({ code: 'network', status: 502 })
  })

  it('repassa o cancelamento sem transformar em erro de rede', async () => {
    mockFetch(() => {
      throw new DOMException('Aborted', 'AbortError')
    })
    const error = await requestImage({ model: 'a/b', prompt: 'x' }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DOMException)
    expect(describeApiError(error)).toBe('Operação cancelada.')
  })
})

describe('consultas ao servidor local', () => {
  it('lista os modelos e pede atualização quando solicitado', async () => {
    const fetchMock = mockFetch(() => jsonResponse({ data: [nanoBanana] }))
    expect(await fetchModels()).toEqual([nanoBanana])
    await fetchModels(true)
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/models', '/api/models?refresh=1'])
  })

  it('consulta os provedores pelo id do modelo', async () => {
    const fetchMock = mockFetch(() => jsonResponse({ endpoints: [{ provider_name: 'Seed', provider_slug: 'seed' }] }))
    const endpoints = await fetchModelEndpoints('bytedance-seed/seedream-5-0-flash')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/models/bytedance-seed/seedream-5-0-flash/endpoints')
    expect(endpoints).toHaveLength(1)
  })

  it('lê o uso da chave', async () => {
    mockFetch(() => jsonResponse({ data: { usage: 1.5, limit: 50, limit_remaining: 48.5 } }))
    expect(await fetchKeyInfo()).toEqual({ usage: 1.5, limit: 50, limit_remaining: 48.5 })
  })
})

describe('describeApiError', () => {
  const describeStatus = (status: number, limitSource?: string, code?: string) =>
    describeApiError(new ApiError('mensagem da API', status, code, limitSource))

  it('explica cada erro de cobrança', () => {
    expect(describeStatus(402, 'openrouter_credits')).toMatch(/Créditos insuficientes/)
    expect(describeStatus(402, 'openrouter_in_flight_budget')).toMatch(/Aguarde alguns segundos/)
    expect(describeStatus(403, 'openrouter_key_limit')).toMatch(/limite de gastos desta chave/)
  })

  it('explica chave inválida, excesso de requisições e falha do provedor', () => {
    expect(describeStatus(401)).toMatch(/Chave da OpenRouter inválida/)
    expect(describeStatus(429)).toMatch(/Muitas requisições/)
    expect(describeStatus(502)).toMatch(/não foi cobrada/)
  })

  it('usa a mensagem pronta dos erros gerados pelo próprio editor', () => {
    expect(describeStatus(503, undefined, 'missing_api_key')).toBe('mensagem da API')
    expect(describeStatus(502, undefined, 'empty_result')).toBe('mensagem da API')
  })

  it('usa a mensagem da API nos demais casos', () => {
    expect(describeStatus(400)).toBe('mensagem da API')
    expect(describeApiError(new Error('falhou'))).toBe('falhou')
    expect(describeApiError('texto solto')).toBe('Ocorreu um erro inesperado.')
  })
})

describe('bytes e formatos', () => {
  it('decodifica base64', () => {
    expect([...base64ToBytes('AQID')]).toEqual([1, 2, 3])
    expect(base64ToBytes('')).toHaveLength(0)
  })

  it('reconhece PNG, JPEG, GIF e WebP pelos primeiros bytes', () => {
    expect(sniffMediaType(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png')
    expect(sniffMediaType(new Uint8Array([0xff, 0xd8, 0xff]))).toBe('image/jpeg')
    expect(sniffMediaType(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBe('image/gif')
    expect(sniffMediaType(new TextEncoder().encode('RIFF\0\0\0\0WEBP'))).toBe('image/webp')
    expect(sniffMediaType(new Uint8Array([1, 2, 3]))).toBe('image/png')
  })
})
