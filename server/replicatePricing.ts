/**
 * Tarifas públicas da Replicate (USD por segundo de predict_time).
 * Fonte: https://replicate.com/pricing — a API não devolve o custo em dólares.
 */
export const REPLICATE_HARDWARE_USD_PER_SEC: Readonly<Record<string, number>> = {
  cpu: 0.0001,
  'gpu-t4': 0.000225,
  'gpu-a40': 0.000575,
  'gpu-a100': 0.00115,
  'gpu-a100-large': 0.0014,
  'gpu-a100-large-2x': 0.0028,
  'gpu-l40s': 0.000975,
  'gpu-l40s-2x': 0.00195,
  'gpu-h100': 0.001525,
}

/** Hardware típico dos modelos que usamos (páginas oficiais / fallback seguro). */
export const REPLICATE_MODEL_HARDWARE: Readonly<Record<string, string>> = {
  'lucataco/remove-bg': 'gpu-t4',
  'nightmareai/real-esrgan': 'gpu-t4',
}

export const DEFAULT_REPLICATE_HARDWARE = 'gpu-t4'

export interface ReplicateCostEstimate {
  /** Custo estimado em USD; null se não houver predict_time. */
  cost: number | null
  hardware: string | null
  ratePerSec: number | null
  predictTime: number | null
}

export function resolveReplicateHardware(model?: string | null, hardware?: string | null): string {
  const fromPrediction = hardware?.trim()
  if (fromPrediction && REPLICATE_HARDWARE_USD_PER_SEC[fromPrediction] != null) return fromPrediction
  if (model && REPLICATE_MODEL_HARDWARE[model]) return REPLICATE_MODEL_HARDWARE[model]
  if (fromPrediction) return fromPrediction
  return DEFAULT_REPLICATE_HARDWARE
}

/**
 * Estima o custo de uma predição: `predict_time × $/s do hardware`.
 * A Replicate fatura o tempo de execução; o valor em USD não vem na resposta da API.
 */
export function estimateReplicateCost(input: {
  predictTimeSec?: number | null
  hardware?: string | null
  model?: string | null
}): ReplicateCostEstimate {
  const raw = input.predictTimeSec
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return { cost: null, hardware: null, ratePerSec: null, predictTime: null }
  }
  const hardware = resolveReplicateHardware(input.model, input.hardware)
  const ratePerSec = REPLICATE_HARDWARE_USD_PER_SEC[hardware] ?? REPLICATE_HARDWARE_USD_PER_SEC[DEFAULT_REPLICATE_HARDWARE]
  return {
    cost: raw * ratePerSec,
    hardware,
    ratePerSec,
    predictTime: raw,
  }
}
