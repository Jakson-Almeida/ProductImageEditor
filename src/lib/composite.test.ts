import { describe, expect, it } from 'vitest'
import { blendWithMask } from './composite.ts'

function pixels(...rgba: number[][]): Uint8ClampedArray {
  return new Uint8ClampedArray(rgba.flat())
}

describe('composição por máscara', () => {
  const base = pixels([10, 20, 30, 255], [40, 50, 60, 255], [70, 80, 90, 200])
  const edited = pixels([210, 220, 230, 255], [240, 250, 0, 255], [0, 0, 0, 100])

  it('máscara zerada mantém a imagem original byte a byte', () => {
    const out = blendWithMask(base, edited, new Uint8ClampedArray([0, 0, 0]))
    expect([...out]).toEqual([...base])
  })

  it('máscara cheia usa a imagem editada byte a byte', () => {
    const out = blendWithMask(base, edited, new Uint8ClampedArray([255, 255, 255]))
    expect([...out]).toEqual([...edited])
  })

  it('cada pixel segue o próprio peso da máscara', () => {
    const out = blendWithMask(base, edited, new Uint8ClampedArray([0, 255, 0]))
    expect([...out]).toEqual([10, 20, 30, 255, 240, 250, 0, 255, 70, 80, 90, 200])
  })

  it('pesos intermediários interpolam todos os canais, inclusive o alfa', () => {
    const out = blendWithMask(pixels([0, 100, 200, 0]), pixels([255, 100, 0, 255]), new Uint8ClampedArray([51]))
    // 51/255 = 20% do caminho entre a original e a editada.
    expect([...out]).toEqual([51, 100, 160, 51])
  })

  it('não altera as imagens de entrada', () => {
    const baseCopy = [...base]
    const editedCopy = [...edited]
    blendWithMask(base, edited, new Uint8ClampedArray([128, 128, 128]))
    expect([...base]).toEqual(baseCopy)
    expect([...edited]).toEqual(editedCopy)
  })

  it('recusa tamanhos incompatíveis', () => {
    expect(() => blendWithMask(base, edited, new Uint8ClampedArray([0, 0]))).toThrow()
    expect(() => blendWithMask(base, pixels([1, 2, 3, 4]), new Uint8ClampedArray([0, 0, 0]))).toThrow()
  })
})
