import { describe, expect, it } from 'vitest'
import { modeFromModifiers, polygonArea, rectBetween } from './gesture.ts'

const doc = { width: 800, height: 600 }

describe('gestos de seleção', () => {
  it('Shift soma, Alt subtrai e Alt tem prioridade', () => {
    expect(modeFromModifiers({ shiftKey: false, altKey: false })).toBe('replace')
    expect(modeFromModifiers({ shiftKey: true, altKey: false })).toBe('add')
    expect(modeFromModifiers({ shiftKey: false, altKey: true })).toBe('subtract')
    expect(modeFromModifiers({ shiftKey: true, altKey: true })).toBe('subtract')
  })

  it('monta o retângulo em qualquer direção de arrasto', () => {
    const expected = { x: 100, y: 50, width: 200, height: 150 }
    expect(rectBetween({ x: 100, y: 50 }, { x: 300, y: 200 }, doc)).toEqual(expected)
    expect(rectBetween({ x: 300, y: 200 }, { x: 100, y: 50 }, doc)).toEqual(expected)
    expect(rectBetween({ x: 300, y: 50 }, { x: 100, y: 200 }, doc)).toEqual(expected)
  })

  it('limita o retângulo ao documento', () => {
    expect(rectBetween({ x: -80, y: -40 }, { x: 900, y: 700 }, doc)).toEqual({ x: 0, y: 0, width: 800, height: 600 })
    expect(rectBetween({ x: 700, y: 500 }, { x: 5000, y: 5000 }, doc)).toEqual({
      x: 700,
      y: 500,
      width: 100,
      height: 100,
    })
  })

  it('alinha o retângulo aos pixels', () => {
    expect(rectBetween({ x: 10.4, y: 20.6 }, { x: 30.5, y: 40.2 }, doc)).toEqual({ x: 10, y: 21, width: 21, height: 19 })
  })

  it('um clique sem arrastar gera um retângulo vazio', () => {
    const rect = rectBetween({ x: 120, y: 80 }, { x: 120, y: 80 }, doc)
    expect(rect.width).toBe(0)
    expect(rect.height).toBe(0)
  })

  it('um arrasto todo fora do documento gera um retângulo vazio', () => {
    expect(rectBetween({ x: 900, y: 100 }, { x: 1200, y: 300 }, doc).width).toBe(0)
  })

  it('calcula a área de um polígono', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    expect(polygonArea(square)).toBe(100)
    expect(polygonArea([...square].reverse())).toBe(100)
    expect(polygonArea([{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 0, y: 6 }])).toBe(24)
    // Pontos alinhados não formam área.
    expect(polygonArea([{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }])).toBe(0)
  })
})
