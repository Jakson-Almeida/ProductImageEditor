import { describe, expect, it } from 'vitest'
import { closestAspectRatio, parseAspectRatio, sortAspectRatios } from './aspectRatio.ts'

describe('parseAspectRatio', () => {
  it('lê proporções inteiras e decimais', () => {
    expect(parseAspectRatio('16:9')).toBeCloseTo(16 / 9)
    expect(parseAspectRatio('1:1')).toBe(1)
    expect(parseAspectRatio('9:19.5')).toBeCloseTo(9 / 19.5)
    expect(parseAspectRatio(' 4 : 3 ')).toBeCloseTo(4 / 3)
  })

  it('devolve null para "auto" e valores inválidos', () => {
    for (const value of ['auto', '', '16x9', '16:', ':9', '0:9', '16:0', 'a:b']) {
      expect(parseAspectRatio(value)).toBeNull()
    }
  })
})

describe('closestAspectRatio', () => {
  const options = ['1:1', '2:3', '3:2', '4:3', '9:16', '16:9', '21:9', 'auto']

  it('encontra a proporção exata', () => {
    expect(closestAspectRatio(1920, 1080, options)).toBe('16:9')
    expect(closestAspectRatio(1024, 1024, options)).toBe('1:1')
    expect(closestAspectRatio(1080, 1920, options)).toBe('9:16')
  })

  it('escolhe a mais próxima quando não há uma exata', () => {
    expect(closestAspectRatio(1000, 700, options)).toBe('3:2')
    expect(closestAspectRatio(1672, 941, options)).toBe('16:9')
    expect(closestAspectRatio(3000, 1000, options)).toBe('21:9')
    expect(closestAspectRatio(500, 2000, options)).toBe('9:16')
  })

  it('trata retrato e paisagem de forma simétrica', () => {
    // 1,4 fica entre 4:3 e 3:2; o inverso deve cair na proporção espelhada.
    expect(closestAspectRatio(1400, 1000, ['4:3', '3:2', '3:4', '2:3'])).toBe('4:3')
    expect(closestAspectRatio(1000, 1400, ['4:3', '3:2', '3:4', '2:3'])).toBe('3:4')
  })

  it('nunca escolhe "auto"', () => {
    expect(closestAspectRatio(800, 600, ['auto'])).toBeNull()
    expect(closestAspectRatio(800, 600, ['auto', '1:1'])).toBe('1:1')
  })

  it('devolve null sem opções ou com tamanho inválido', () => {
    expect(closestAspectRatio(800, 600, [])).toBeNull()
    expect(closestAspectRatio(0, 600, options)).toBeNull()
    expect(closestAspectRatio(800, Number.NaN, options)).toBeNull()
  })
})

describe('sortAspectRatios', () => {
  it('ordena do mais alto para o mais largo, sem alterar a lista original', () => {
    const input = ['16:9', '1:1', '9:16', '4:3', '3:4']
    expect(sortAspectRatios(input)).toEqual(['9:16', '3:4', '1:1', '4:3', '16:9'])
    expect(input[0]).toBe('16:9')
  })
})
