import { describe, expect, it } from 'vitest'
import type { Layer } from '../types/editor.ts'
import {
  clampUpscaleScale,
  MAX_UPSCALE_SIDE,
  resolveUpscaleTarget,
  scaledSize,
  scaleLayerGeometry,
  upscaleBlockedReason,
} from './upscale.ts'

function layer(partial: Partial<Layer> & Pick<Layer, 'id' | 'name'>): Layer {
  return {
    blob: new Blob(),
    width: 100,
    height: 80,
    x: 10,
    y: 20,
    visible: true,
    opacity: 1,
    locked: false,
    ...partial,
  }
}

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

  it('escolhe a camada ativa como alvo', () => {
    const overlay = layer({ id: 'L1', name: 'Recorte', width: 200, height: 150 })
    const target = resolveUpscaleTarget(
      { width: 1024, height: 768, layers: [overlay] },
      'L1',
    )
    expect(target).toMatchObject({ kind: 'layer', label: 'Recorte', width: 200, height: 150 })
  })

  it('usa a imagem principal quando nenhuma camada está ativa', () => {
    const target = resolveUpscaleTarget(
      { width: 1024, height: 768, layers: [layer({ id: 'L1', name: 'A' })] },
      null,
    )
    expect(target).toMatchObject({ kind: 'base', label: 'Imagem principal', width: 1024, height: 768 })
  })

  it('escala a geometria das camadas com o documento', () => {
    const scaled = scaleLayerGeometry([layer({ id: 'a', name: 'A', x: 10, y: 20, width: 100, height: 50 })], 2)
    expect(scaled[0]).toMatchObject({ x: 20, y: 40, width: 200, height: 100 })
  })
})
