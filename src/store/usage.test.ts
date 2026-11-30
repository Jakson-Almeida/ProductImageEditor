import { describe, expect, it } from 'vitest'
import { makeUsageRecord, sumUsage, usageByModel } from './usage.ts'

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
      promptTokens: 176,
      completionTokens: 6144,
      totalTokens: 6320,
      cost: 0.039,
    })
    expect(record.id).toBeTruthy()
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
  ]

  it('totaliza requisições, tokens e custo', () => {
    const totals = sumUsage(records)
    expect(totals.requests).toBe(4)
    expect(totals.totalTokens).toBe(12067)
    expect(totals.cost).toBeCloseTo(0.096)
    expect(totals.unknownCost).toBe(1)
  })

  it('totaliza um registro vazio', () => {
    expect(sumUsage([])).toEqual({ requests: 0, totalTokens: 0, cost: 0, unknownCost: 0 })
  })

  it('agrupa por modelo, do mais caro para o mais barato', () => {
    const groups = usageByModel(records)
    expect(groups.map((group) => group.model)).toEqual(['nano', 'seedream', 'sem-custo'])
    expect(groups[1]).toMatchObject({ requests: 2, totalTokens: 9967 })
    expect(groups[1].cost).toBeCloseTo(0.036)
    expect(groups[2]).toMatchObject({ requests: 1, cost: 0, unknownCost: 1 })
  })
})
