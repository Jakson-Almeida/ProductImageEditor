import { describe, expect, it } from 'vitest'
import { editOnly, gptImage, nanoBanana, singleReference, textOnly } from '../test/fixtures.ts'
import type { ModelEndpoint } from '../types/openrouter.ts'
import {
  aspectChoices,
  effectiveAspect,
  modelChoices,
  qualityChoices,
  resolutionChoices,
} from './modelOptions.ts'
import {
  canEdit,
  canGenerate,
  describePricingLine,
  enumValues,
  formatUsd,
  pickResolution,
  providerOf,
  referenceRange,
  shortModelName,
  summarizePricing,
} from './models.ts'

/** O toLocaleString usa espaço não separável entre "US$" e o número em algumas versões do ICU. */
const plain = (text: string) => text.replace(/\u00a0/g, ' ')

describe('capacidades do modelo', () => {
  it('lê os valores de parâmetros enumerados', () => {
    expect(enumValues(nanoBanana, 'resolution')).toEqual(['1K', '2K', '4K'])
    expect(enumValues(nanoBanana, 'quality')).toEqual([])
    expect(enumValues(undefined, 'resolution')).toEqual([])
    // "n" é um intervalo, não uma enumeração.
    expect(enumValues(nanoBanana, 'n')).toEqual([])
  })

  it('distingue quem gera do zero, quem edita e quem faz os dois', () => {
    expect([canGenerate(nanoBanana), canEdit(nanoBanana)]).toEqual([true, true])
    expect([canGenerate(editOnly), canEdit(editOnly)]).toEqual([false, true])
    expect([canGenerate(textOnly), canEdit(textOnly)]).toEqual([true, false])
    expect(referenceRange(singleReference)).toEqual({ min: 0, max: 1 })
    expect(referenceRange(undefined)).toEqual({ min: 0, max: 0 })
  })

  it('formata o nome e o fornecedor', () => {
    expect(shortModelName(nanoBanana)).toBe('Nano Banana 2.1')
    expect(shortModelName({ id: 'a/b', name: 'Sem prefixo' })).toBe('Sem prefixo')
    expect(shortModelName({ id: 'a/b', name: '' })).toBe('a/b')
    expect(providerOf('google/gemini-nano-banana-2.1')).toBe('google')
  })
})

describe('pickResolution', () => {
  it('escolhe a menor faixa que cobre o documento', () => {
    expect(pickResolution(nanoBanana, 1024)).toBe('1K')
    expect(pickResolution(nanoBanana, 1100)).toBe('1K')
    expect(pickResolution(nanoBanana, 1920)).toBe('2K')
    expect(pickResolution(nanoBanana, 600)).toBe('1K')
  })

  it('não passa do teto, mesmo para documentos maiores', () => {
    expect(pickResolution(nanoBanana, 6000)).toBe('2K')
    expect(pickResolution(nanoBanana, 6000, '4K')).toBe('4K')
    expect(pickResolution(nanoBanana, 3000, '1K')).toBe('1K')
  })

  it('devolve undefined quando o modelo não tem faixas de resolução', () => {
    expect(pickResolution(gptImage, 1920)).toBeUndefined()
    expect(pickResolution(undefined, 1920)).toBeUndefined()
  })

  it('usa a menor faixa do modelo quando todas passam do teto', () => {
    const big = { ...nanoBanana, supported_parameters: { resolution: { type: 'enum' as const, values: ['4K'] } } }
    expect(pickResolution(big, 800)).toBe('4K')
  })
})

describe('preços', () => {
  const perImage: ModelEndpoint[] = [
    {
      provider_name: 'Seed',
      provider_slug: 'seed',
      pricing: [
        { billable: 'output_image', unit: 'image', cost_usd: 0.018 },
        { billable: 'input_image', unit: 'image', cost_usd: 0 },
      ],
    },
  ]
  const tiered: ModelEndpoint[] = [
    {
      provider_name: 'BFL',
      provider_slug: 'bfl',
      pricing: [
        { billable: 'output_image', unit: 'image', cost_usd: 0.048, variant: '1k' },
        { billable: 'output_image', unit: 'image', cost_usd: 0.607, variant: '4k' },
      ],
    },
  ]
  const perToken: ModelEndpoint[] = [
    {
      provider_name: 'Google',
      provider_slug: 'google',
      pricing: [{ billable: 'output_image', unit: 'token', cost_usd: 0.00003 }],
    },
  ]

  it('formata valores em dólar com mais casas para valores pequenos', () => {
    expect(plain(formatUsd(12.5))).toBe('US$ 12,50')
    expect(plain(formatUsd(0.018))).toBe('US$ 0,018')
    expect(plain(formatUsd(0.02))).toBe('US$ 0,02')
    expect(plain(formatUsd(0.0004))).toBe('US$ 0,0004')
    expect(plain(formatUsd(0))).toBe('US$ 0,00')
    expect(plain(formatUsd(1234.5))).toBe('US$ 1.234,50')
  })

  it('resume o preço por imagem', () => {
    expect(plain(summarizePricing(perImage))).toBe('US$ 0,018 por imagem')
  })

  it('indica "a partir de" quando o preço varia', () => {
    expect(plain(summarizePricing(tiered))).toBe('a partir de US$ 0,048 por imagem')
  })

  it('converte preço por token em preço por milhão de tokens', () => {
    expect(plain(summarizePricing(perToken))).toBe('US$ 30,00 por milhão de tokens de saída')
  })

  it('avisa quando não há preço de saída', () => {
    expect(summarizePricing([])).toBe('Preço não informado')
    expect(summarizePricing([{ provider_name: 'X', provider_slug: 'x' }])).toBe('Preço não informado')
  })

  it('descreve cada linha de preço', () => {
    expect(plain(describePricingLine({ billable: 'output_image', unit: 'image', cost_usd: 0.607, variant: '4k' }))).toBe(
      'US$ 0,607 por imagem gerada (4k)',
    )
    expect(plain(describePricingLine({ billable: 'input_text', unit: 'token', cost_usd: 0.000005 }))).toBe(
      'US$ 5,00 por milhão de tokens de texto de entrada',
    )
  })
})

describe('opções exibidas para cada modelo', () => {
  const models = [nanoBanana, gptImage, editOnly, textOnly]
  const enabled = models.map((model) => model.id)

  it('lista para gerar só os modelos que geram do zero', () => {
    const choices = modelChoices(models, enabled, 'generate', nanoBanana.id)
    expect(choices.map((choice) => choice.value)).toEqual([nanoBanana.id, gptImage.id, textOnly.id])
    expect(choices[0].label).toBe('Nano Banana 2.1')
  })

  it('lista para editar só os modelos que aceitam imagem', () => {
    const choices = modelChoices(models, enabled, 'edit', nanoBanana.id)
    expect(choices.map((choice) => choice.value)).toEqual([nanoBanana.id, gptImage.id, editOnly.id])
  })

  it('mantém o modelo em uso na lista mesmo que esteja desabilitado', () => {
    const choices = modelChoices(models, [gptImage.id], 'generate', nanoBanana.id)
    expect(choices.map((choice) => choice.value)).toEqual([nanoBanana.id, gptImage.id])
  })

  it('sem o catálogo carregado, mostra os ids habilitados', () => {
    const choices = modelChoices([], [nanoBanana.id, editOnly.id], 'generate', nanoBanana.id)
    expect(choices).toEqual([
      { value: nanoBanana.id, label: nanoBanana.id },
      { value: editOnly.id, label: editOnly.id },
    ])
  })

  it('omite modelos habilitados que saíram do catálogo', () => {
    const choices = modelChoices(models, [nanoBanana.id, 'antigo/removido'], 'generate', nanoBanana.id)
    expect(choices.map((choice) => choice.value)).toEqual([nanoBanana.id])
  })

  it('ordena as proporções e põe "Automática" na frente', () => {
    expect(aspectChoices(gptImage).map((choice) => choice.value)).toEqual(['auto', '2:3', '1:1', '3:2', '16:9'])
    expect(aspectChoices(gptImage)[0].label).toBe('Automática')
    expect(aspectChoices(singleReference)).toEqual([])
  })

  it('usa a proporção desejada quando existe, senão 1:1', () => {
    expect(effectiveAspect(nanoBanana, '21:9')).toBe('21:9')
    expect(effectiveAspect(editOnly, '21:9')).toBe('1:1')
    expect(effectiveAspect(singleReference, '16:9')).toBeUndefined()
  })

  it('oferece resolução e qualidade só para quem aceita', () => {
    expect(resolutionChoices(nanoBanana).map((choice) => choice.value)).toEqual(['auto', '1K', '2K', '4K'])
    expect(resolutionChoices(gptImage)).toEqual([])
    expect(qualityChoices(gptImage).map((choice) => choice.label)).toEqual(['Automática', 'Baixa', 'Média', 'Alta'])
    expect(qualityChoices(nanoBanana)).toEqual([])
  })
})
