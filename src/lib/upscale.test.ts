import { describe, expect, it } from 'vitest'
import {
  clampUpscaleScale,
  MAX_UPSCALE_SIDE,
  scaledSize,
  upscaleBlockedReason,
} from './upscale.ts'

describe('upscale', () => {
  it('limita o fator entre 1 e 10', () => {
    expect(clampUpscaleScale(0)).toBe(1)
    expect(clampUpscaleScale(2.46)).toBe(2.5)
    expect(clampUpscaleScale(99)).toBe(10)
  })

  it('calcula o tamanho resultante', () => {
    expect(scaledSize({ width: 512, height: 256 }, 2)).toEqual({ width: 1024, height: 512 })
  })

  it('bloqueia resultados acima do limite de lado', () => {
    expect(upscaleBlockedReason({ width: 5000, height: 4000 }, 2)).toMatch(String(MAX_UPSCALE_SIDE))
    expect(upscaleBlockedReason({ width: 512, height: 512 }, 2)).toBeNull()
    expect(upscaleBlockedReason({ width: 512, height: 512 }, 1)).toMatch(/maior que 1/)
  })
})
