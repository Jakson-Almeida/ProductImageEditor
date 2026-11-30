import { describe, expect, it } from 'vitest'
import {
  makeUsageRecord,
  recordsOnLocalDay,
  startOfLocalDay,
  sumUsage,
  sumUsageToday,
  usageByModel,
} from './usage.ts'

describe('registro de uso', () => {
  it('guarda tokens e custo informados pela API', () => {
    const record = makeUsageRecord(
      'google/gemini-nano-banana-2.1',
      'region',
      { prompt_tokens: 176, completion_tokens: 6144, total_tokens: 6320, cost: 0.039 },
      1_800_000_000_000,
    )
    expect(record).toMatchObject({
      at: 1_800_000_000_000,
      model: 'google/gemini-nano-banana-2.1',
      operation: 'region',
      provider: 'openrouter',
      promptTokens: 176,
      completionTokens: 6144,
      totalTokens: 6320,
      predictTime: null,
      cost: 0.039,
      costEstimated: false,
    })
    expect(record.id).toBeTruthy()
  })

  it('registra operações da Replicate com tempo e custo estimado', () => {
    const record = makeUsageRecord(
      'lucataco/remove-bg',
      'rembg',
      {
        cost: 0.00045,
        predict_time: 2,
        hardware: 'gpu-t4',
        cost_estimated: true,
        provider: 'replicate',
      },
      10,
    )
    expect(record).toMatchObject({
      operation: 'rembg',
      provider: 'replicate',
      totalTokens: 0,
      predictTime: 2,
      cost: 0.00045,
      costEstimated: true,
    })
  })

  it('infere provider replicate a partir da operação upscale', () => {
    const record = makeUsageRecord('nightmareai/real-esrgan', 'upscale', { cost: 0.001 })
    expect(record.provider).toBe('replicate')
    expect(record.costEstimated).toBe(true)
  })

  it('soma os tokens quando a API não informa o total', () => {
    const record = makeUsageRecord('a/b', 'generate', { prompt_tokens: 10, completion_tokens: 90 })
    expect(record.totalTokens).toBe(100)
  })

  it('marca o custo como desconhecido quando a resposta não traz o valor', () => {
    expect(makeUsageRecord('a/b', 'edit', {}).cost).toBeNull()
    expect(makeUsageRecord('a/b', 'edit', { cost: Number.NaN }).cost).toBeNull()
    expect(makeUsageRecord('a/b', 'edit', { cost: 0 }).cost).toBe(0)
    expect(makeUsageRecord('a/b', 'edit', {})).toMatchObject({ promptTokens: 0, completionTokens: 0, totalTokens: 0 })
  })

  it('gera ids diferentes para registros do mesmo instante', () => {
    const first = makeUsageRecord('a/b', 'generate', {}, 5)
    const second = makeUsageRecord('a/b', 'generate', {}, 5)
    expect(first.id).not.toBe(second.id)
  })

  const records = [
    makeUsageRecord('seedream', 'generate', { total_tokens: 3647, cost: 0.018 }, 1),
    makeUsageRecord('nano', 'edit', { total_tokens: 2000, cost: 0.06 }, 2),
    makeUsageRecord('seedream', 'region', { total_tokens: 6320, cost: 0.018 }, 3),
    makeUsageRecord('sem-custo', 'generate', { total_tokens: 100 }, 4),
    makeUsageRecord(
      'lucataco/remove-bg',
      'rembg',
      { cost: 0.00045, predict_time: 2, provider: 'replicate', cost_estimated: true },
      5,
    ),
  ]

  it('totaliza requisições, tokens e custo (OpenRouter + Replicate)', () => {
    const totals = sumUsage(records)
    expect(totals.requests).toBe(5)
    expect(totals.totalTokens).toBe(12067)
    expect(totals.cost).toBeCloseTo(0.09645)
    expect(totals.unknownCost).toBe(1)
    expect(totals.openRouterCost).toBeCloseTo(0.096)
    expect(totals.replicateCost).toBeCloseTo(0.00045)
  })

  it('totaliza um registro vazio', () => {
    expect(sumUsage([])).toEqual({
      requests: 0,
      totalTokens: 0,
      cost: 0,
      unknownCost: 0,
      openRouterCost: 0,
      replicateCost: 0,
    })
  })

  it('agrupa por modelo, do mais caro para o mais barato', () => {
    const groups = usageByModel(records)
    expect(groups.map((group) => group.model)).toEqual([
      'nano',
      'seedream',
      'lucataco/remove-bg',
      'sem-custo',
    ])
    expect(groups[1]).toMatchObject({ requests: 2, totalTokens: 9967 })
    expect(groups[1].cost).toBeCloseTo(0.036)
    expect(groups[3]).toMatchObject({ requests: 1, cost: 0, unknownCost: 1 })
  })

  it('soma só o gasto do dia local', () => {
    const noon = startOfLocalDay(1_700_000_000_000) + 12 * 60 * 60 * 1000
    const yesterday = noon - 24 * 60 * 60 * 1000
    const dayRecords = [
      makeUsageRecord('a', 'generate', { cost: 0.1 }, yesterday),
      makeUsageRecord('b', 'edit', { cost: 0.2 }, noon),
      makeUsageRecord('c', 'rembg', { cost: 0.05, provider: 'replicate', cost_estimated: true }, noon + 1),
    ]
    expect(recordsOnLocalDay(dayRecords, noon)).toHaveLength(2)
    expect(sumUsageToday(dayRecords, noon).cost).toBeCloseTo(0.25)
  })
})
