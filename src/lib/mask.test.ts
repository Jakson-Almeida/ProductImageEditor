import { describe, expect, it } from 'vitest'
import { extractAlpha, featherInside, featherMask, findEdgePixels, maskBounds } from './mask.ts'

/** Máscara a partir de linhas de texto: "#" selecionado, "." fora. */
function mask(...rows: string[]): { data: Uint8ClampedArray; width: number; height: number } {
  const width = rows[0].length
  const data = new Uint8ClampedArray(width * rows.length)
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) data[y * width + x] = row[x] === '#' ? 255 : 0
  })
  return { data, width, height: rows.length }
}

/** Máscara com um retângulo selecionado. */
function rectMask(width: number, height: number, x0: number, y0: number, x1: number, y1: number) {
  const data = new Uint8ClampedArray(width * height)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[y * width + x] = 255
  return data
}

describe('extractAlpha', () => {
  it('copia o quarto byte de cada pixel', () => {
    const rgba = new Uint8ClampedArray([1, 2, 3, 10, 4, 5, 6, 20, 7, 8, 9, 30])
    expect([...extractAlpha(rgba)]).toEqual([10, 20, 30])
  })
})

describe('maskBounds', () => {
  it('devolve null para uma máscara vazia', () => {
    const { data, width, height } = mask('....', '....')
    expect(maskBounds(data, width, height)).toBeNull()
  })

  it('envolve todos os pixels selecionados', () => {
    const { data, width, height } = mask('......', '..##..', '.###..', '......')
    expect(maskBounds(data, width, height)).toEqual({ x: 1, y: 1, width: 3, height: 2 })
  })

  it('cobre o documento inteiro quando tudo está selecionado', () => {
    const { data, width, height } = mask('###', '###')
    expect(maskBounds(data, width, height)).toEqual({ x: 0, y: 0, width: 3, height: 2 })
  })

  it('ignora pixels abaixo do limiar', () => {
    const data = new Uint8ClampedArray([0, 5, 0, 0, 200, 0])
    expect(maskBounds(data, 3, 2)).toEqual({ x: 1, y: 1, width: 1, height: 1 })
    expect(maskBounds(data, 3, 2, { threshold: 1 })).toEqual({ x: 1, y: 0, width: 1, height: 2 })
  })

  it('lê o canal alfa direto de um vetor RGBA', () => {
    const rgba = new Uint8ClampedArray(2 * 2 * 4)
    rgba[3 * 4 + 3] = 255 // pixel (1, 1)
    expect(maskBounds(rgba, 2, 2, { stride: 4, offset: 3 })).toEqual({ x: 1, y: 1, width: 1, height: 1 })
  })
})

describe('findEdgePixels', () => {
  it('não encontra contorno em máscara vazia ou totalmente selecionada', () => {
    expect(findEdgePixels(mask('...', '...').data, 3, 2)).toHaveLength(0)
    expect(findEdgePixels(mask('###', '###').data, 3, 2)).toHaveLength(0)
  })

  it('marca só a borda de dentro de um bloco selecionado', () => {
    const { data, width, height } = mask('.....', '.###.', '.###.', '.###.', '.....')
    const edges = [...findEdgePixels(data, width, height)]
    // Os 8 pixels em volta do centro (2, 2), que fica de fora.
    expect(edges).toEqual([6, 7, 8, 11, 13, 16, 17, 18])
  })

  it('a margem da imagem não conta como contorno', () => {
    const { data, width, height } = mask('##.', '##.', '##.')
    // Só a coluna que encosta na parte não selecionada.
    expect([...findEdgePixels(data, width, height)]).toEqual([1, 4, 7])
  })

  it('aceita vetores RGBA', () => {
    const rgba = new Uint8ClampedArray(3 * 1 * 4)
    rgba[3] = 255
    rgba[7] = 255
    expect([...findEdgePixels(rgba, 3, 1, { stride: 4, offset: 3 })]).toEqual([1])
  })
})

describe('featherMask', () => {
  it('com raio zero devolve uma cópia idêntica', () => {
    const { data, width, height } = mask('.#.', '###')
    const out = featherMask(data, width, height, 0)
    expect([...out]).toEqual([...data])
    expect(out).not.toBe(data)
  })

  it('mantém máscaras uniformes como estão', () => {
    const full = new Uint8ClampedArray(25).fill(255)
    expect([...featherMask(full, 5, 5, 2)]).toEqual([...full])
    expect([...featherMask(new Uint8ClampedArray(25), 5, 5, 2)]).toEqual(new Array(25).fill(0))
  })

  it('cria uma rampa crescente na borda, valendo cerca de metade sobre ela', () => {
    const width = 40
    const data = rectMask(width, 1, 20, 0, 40, 1)
    const out = featherMask(data, width, 1, 4)
    expect(out[5]).toBe(0)
    expect(out[35]).toBe(255)
    for (let x = 10; x < 30; x++) expect(out[x + 1]).toBeGreaterThanOrEqual(out[x])
    // A borda fica entre os pixels 19 e 20: os dois lados somam ~255.
    expect(out[19] + out[20]).toBeGreaterThan(245)
    expect(out[19] + out[20]).toBeLessThan(265)
  })

  it('suaviza nas duas direções', () => {
    const data = rectMask(21, 21, 8, 8, 13, 13)
    const out = featherMask(data, 21, 21, 2)
    const at = (x: number, y: number) => out[y * 21 + x]
    expect(at(10, 10)).toBeGreaterThan(at(8, 10))
    expect(at(8, 10)).toBeGreaterThan(at(6, 10))
    expect(at(10, 6)).toBe(at(6, 10))
    expect(at(0, 0)).toBe(0)
  })
})

describe('featherInside', () => {
  const width = 80
  const height = 80
  const selection = rectMask(width, height, 20, 20, 60, 60)
  const out = featherInside(selection, width, height, 8)
  const at = (x: number, y: number) => out[y * width + x]

  it('nunca altera pixels fora da seleção', () => {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const inside = x >= 20 && x < 60 && y >= 20 && y < 60
        if (!inside) expect(at(x, y)).toBe(0)
      }
    }
  })

  it('o miolo da seleção fica totalmente opaco', () => {
    expect(at(40, 40)).toBe(255)
    expect(at(30, 50)).toBe(255)
  })

  it('a opacidade cresce da borda para dentro', () => {
    expect(at(20, 40)).toBeLessThan(40)
    for (let x = 20; x < 32; x++) expect(at(x + 1, 40)).toBeGreaterThanOrEqual(at(x, 40))
    expect(at(29, 40)).toBe(255)
  })

  it('com largura zero mantém a máscara original', () => {
    expect([...featherInside(selection, width, height, 0)]).toEqual([...selection])
  })

  it('seleção encostada na margem continua opaca na margem', () => {
    const edge = rectMask(40, 40, 0, 0, 20, 40)
    const result = featherInside(edge, 40, 40, 8)
    expect(result[20 * 40 + 0]).toBe(255)
    expect(result[20 * 40 + 19]).toBeLessThan(40)
    expect(result[20 * 40 + 20]).toBe(0)
  })

  it('reduz a suavização em seleções finas, para o traço não desaparecer', () => {
    // Faixa de 6 px de altura com suavização pedida de 40 px.
    const thin = rectMask(60, 30, 5, 12, 55, 18)
    const result = featherInside(thin, 60, 30, 40)
    const middle = result[15 * 60 + 30]
    expect(middle).toBeGreaterThan(200)
    expect(result[5 * 60 + 30]).toBe(0)
  })
})
