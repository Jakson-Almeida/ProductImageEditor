import { describe, expect, it } from 'vitest'
import {
  DEFAULT_REPLICATE_HARDWARE,
  estimateReplicateCost,
  resolveReplicateHardware,
} from './replicatePricing.ts'

describe('estimateReplicateCost', () => {
  it('estima custo com hardware explícito', () => {
    const estimate = estimateReplicateCost({ predictTimeSec: 2, hardware: 'gpu-t4' })
    expect(estimate.cost).toBeCloseTo(0.00045)
    expect(estimate.hardware).toBe('gpu-t4')
    expect(estimate.predictTime).toBe(2)
  })

  it('usa o hardware padrão do modelo quando a predição não informa', () => {
    const estimate = estimateReplicateCost({
      predictTimeSec: 4,
      model: 'lucataco/remove-bg',
    })
    expect(estimate.hardware).toBe('gpu-t4')
    expect(estimate.cost).toBeCloseTo(0.0009)
  })

  it('cai no hardware padrão global para modelos desconhecidos', () => {
    expect(resolveReplicateHardware('alguem/modelo-x')).toBe(DEFAULT_REPLICATE_HARDWARE)
    const estimate = estimateReplicateCost({ predictTimeSec: 1, model: 'alguem/modelo-x' })
    expect(estimate.cost).toBeCloseTo(0.000225)
  })

  it('devolve custo nulo sem predict_time', () => {
    expect(estimateReplicateCost({}).cost).toBeNull()
    expect(estimateReplicateCost({ predictTimeSec: Number.NaN }).cost).toBeNull()
    expect(estimateReplicateCost({ predictTimeSec: -1 }).cost).toBeNull()
  })
})
