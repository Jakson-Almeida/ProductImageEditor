import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ImageUsage } from '../types/openrouter.ts'

export type UsageOperation = 'generate' | 'edit' | 'region' | 'rembg' | 'upscale'
export type UsageProvider = 'openrouter' | 'replicate'

/** Uma requisição de imagem concluída (e, portanto, cobrada). */
export interface UsageRecord {
  id: string
  at: number
  model: string
  operation: UsageOperation
  provider: UsageProvider
  promptTokens: number
  completionTokens: number
  totalTokens: number
  /** Segundos de predict_time (Replicate); null nas operações OpenRouter. */
  predictTime: number | null
  /** Custo em dólares; null quando a resposta não trouxe / não foi possível estimar. */
  cost: number | null
  /** true quando o custo veio de estimativa (Replicate), não da fatura da API. */
  costEstimated: boolean
}

export interface UsageTotals {
  requests: number
  totalTokens: number
  cost: number
  /** Requisições cuja resposta não informou o custo. */
  unknownCost: number
  /** Soma só das requisições OpenRouter com custo conhecido. */
  openRouterCost: number
  /** Soma só das requisições Replicate com custo estimado. */
  replicateCost: number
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
  persist((): UsageState => ({ records: [] }), {
    name: 'ai-studio:usage',
    version: 2,
    migrate: (persisted, version) => {
      const state = (persisted ?? { records: [] }) as UsageState
      if (version >= 2) return state
      return {
        records: (state.records ?? []).map((record) => {
          const operation = record.operation
          const provider: UsageProvider =
            record.provider ??
            (operation === 'rembg' || operation === 'upscale' ? 'replicate' : 'openrouter')
          return {
            ...record,
            provider,
            predictTime: record.predictTime ?? null,
            costEstimated: record.costEstimated ?? provider === 'replicate',
          }
        }),
      }
    },
  }),
)

function resolveProvider(operation: UsageOperation, usage: ImageUsage): UsageProvider {
  if (usage.provider === 'replicate' || usage.provider === 'openrouter') return usage.provider
  if (operation === 'rembg' || operation === 'upscale') return 'replicate'
  return 'openrouter'
}

export function makeUsageRecord(
  model: string,
  operation: UsageOperation,
  usage: ImageUsage,
  now = Date.now(),
): UsageRecord {
  const promptTokens = usage.prompt_tokens ?? 0
  const completionTokens = usage.completion_tokens ?? 0
  const provider = resolveProvider(operation, usage)
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    at: now,
    model,
    operation,
    provider,
    promptTokens,
    completionTokens,
    totalTokens: usage.total_tokens ?? promptTokens + completionTokens,
    predictTime:
      typeof usage.predict_time === 'number' && Number.isFinite(usage.predict_time) ? usage.predict_time : null,
    cost: typeof usage.cost === 'number' && Number.isFinite(usage.cost) ? usage.cost : null,
    costEstimated: Boolean(usage.cost_estimated) || provider === 'replicate',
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
  const totals: UsageTotals = {
    requests: 0,
    totalTokens: 0,
    cost: 0,
    unknownCost: 0,
    openRouterCost: 0,
    replicateCost: 0,
  }
  for (const record of records) {
    totals.requests++
    totals.totalTokens += record.totalTokens
    if (record.cost === null) totals.unknownCost++
    else {
      totals.cost += record.cost
      if (record.provider === 'replicate') totals.replicateCost += record.cost
      else totals.openRouterCost += record.cost
    }
  }
  return totals
}

/** Início do dia civil no fuso local (00:00:00.000). */
export function startOfLocalDay(now = Date.now()): number {
  const date = new Date(now)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** Registros cujo `at` cai no dia local de `now`. */
export function recordsOnLocalDay(records: readonly UsageRecord[], now = Date.now()): UsageRecord[] {
  const start = startOfLocalDay(now)
  const end = start + 24 * 60 * 60 * 1000
  return records.filter((record) => record.at >= start && record.at < end)
}

export function sumUsageToday(records: readonly UsageRecord[], now = Date.now()): UsageTotals {
  return sumUsage(recordsOnLocalDay(records, now))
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
