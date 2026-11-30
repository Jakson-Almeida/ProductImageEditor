import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ImageUsage } from '../types/openrouter.ts'

export type UsageOperation = 'generate' | 'edit' | 'region'

/** Uma requisição de imagem concluída (e, portanto, cobrada). */
export interface UsageRecord {
  id: string
  at: number
  model: string
  operation: UsageOperation
  promptTokens: number
  completionTokens: number
  totalTokens: number
  /** Custo em dólares informado pela OpenRouter; null quando a resposta não trouxe o valor. */
  cost: number | null
}

export interface UsageTotals {
  requests: number
  totalTokens: number
  cost: number
  /** Requisições cuja resposta não informou o custo. */
  unknownCost: number
}

export interface ModelUsage extends UsageTotals {
  model: string
}

/** O registro guarda só as requisições mais recentes para não crescer sem limite. */
export const MAX_USAGE_RECORDS = 1000

interface UsageState {
  records: UsageRecord[]
}

export const useUsage = create<UsageState>()(
  persist((): UsageState => ({ records: [] }), { name: 'ai-studio:usage', version: 1 }),
)

export function makeUsageRecord(
  model: string,
  operation: UsageOperation,
  usage: ImageUsage,
  now = Date.now(),
): UsageRecord {
  const promptTokens = usage.prompt_tokens ?? 0
  const completionTokens = usage.completion_tokens ?? 0
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    at: now,
    model,
    operation,
    promptTokens,
    completionTokens,
    totalTokens: usage.total_tokens ?? promptTokens + completionTokens,
    cost: typeof usage.cost === 'number' && Number.isFinite(usage.cost) ? usage.cost : null,
  }
}

export function recordUsage(model: string, operation: UsageOperation, usage: ImageUsage): UsageRecord {
  const record = makeUsageRecord(model, operation, usage)
  useUsage.setState((state) => ({ records: [...state.records, record].slice(-MAX_USAGE_RECORDS) }))
  return record
}

export function clearUsage() {
  useUsage.setState({ records: [] })
}

export function sumUsage(records: readonly UsageRecord[]): UsageTotals {
  const totals: UsageTotals = { requests: 0, totalTokens: 0, cost: 0, unknownCost: 0 }
  for (const record of records) {
    totals.requests++
    totals.totalTokens += record.totalTokens
    if (record.cost === null) totals.unknownCost++
    else totals.cost += record.cost
  }
  return totals
}

/** Totais por modelo, do mais caro para o mais barato. */
export function usageByModel(records: readonly UsageRecord[]): ModelUsage[] {
  const groups = new Map<string, UsageRecord[]>()
  for (const record of records) {
    const group = groups.get(record.model)
    if (group) group.push(record)
    else groups.set(record.model, [record])
  }
  return [...groups.entries()]
    .map(([model, group]) => ({ model, ...sumUsage(group) }))
    .sort((a, b) => b.cost - a.cost || b.requests - a.requests)
}
