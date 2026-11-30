import { describe, expect, it } from 'vitest'
import { clampZoom, fitView, formatZoom, MAX_ZOOM, MIN_ZOOM, screenToDoc, stepZoom, zoomAt } from './view.ts'

describe('zoom', () => {
  it('limita o zoom ao intervalo permitido', () => {
    expect(clampZoom(0.001)).toBe(MIN_ZOOM)
    expect(clampZoom(1000)).toBe(MAX_ZOOM)
    expect(clampZoom(1.5)).toBe(1.5)
  })

  it('sobe e desce pelos degraus de zoom', () => {
    expect(stepZoom(1, 1)).toBe(1.5)
    expect(stepZoom(1, -1)).toBe(0.75)
    expect(stepZoom(0.6, 1)).toBeCloseTo(2 / 3)
    expect(stepZoom(0.6, -1)).toBe(0.5)
    expect(stepZoom(MAX_ZOOM, 1)).toBe(MAX_ZOOM)
    expect(stepZoom(MIN_ZOOM, -1)).toBe(MIN_ZOOM)
  })

  it('mantém fixo o ponto da imagem que está sob o ponteiro', () => {
    const view = { zoom: 0.5, x: 120, y: 80 }
    const anchor = { x: 400, y: 300 }
    const before = screenToDoc(view, anchor)
    const zoomed = zoomAt(view, 2, anchor)
    const after = screenToDoc(zoomed, anchor)
    expect(zoomed.zoom).toBe(2)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('respeita os limites ao aplicar zoom em um ponto', () => {
    expect(zoomAt({ zoom: 1, x: 0, y: 0 }, 500, { x: 10, y: 10 }).zoom).toBe(MAX_ZOOM)
  })

  it('formata o zoom como porcentagem', () => {
    expect(formatZoom(1)).toBe('100%')
    expect(formatZoom(0.5191)).toBe('52%')
    expect(formatZoom(0.05)).toBe('5%')
    expect(formatZoom(0.075)).toBe('7,5%')
  })
})

describe('fitView', () => {
  it('encolhe e centraliza uma imagem maior que a área visível', () => {
    const view = fitView({ width: 2000, height: 1000 }, { width: 1064, height: 600 }, 32)
    expect(view.zoom).toBeCloseTo(0.5)
    expect(view.x).toBeCloseTo(32)
    expect(view.y).toBeCloseTo(50)
  })

  it('não amplia imagens pequenas além do zoom máximo pedido', () => {
    const view = fitView({ width: 100, height: 100 }, { width: 1000, height: 800 }, 32, 1)
    expect(view).toEqual({ zoom: 1, x: 450, y: 350 })
  })

  it('amplia quando o zoom máximo permite', () => {
    const view = fitView({ width: 100, height: 100 }, { width: 1064, height: 864 }, 32, 8)
    expect(view.zoom).toBe(8)
  })

  it('devolve uma visualização neutra enquanto a área não foi medida', () => {
    expect(fitView({ width: 800, height: 600 }, { width: 0, height: 0 })).toEqual({ zoom: 1, x: 0, y: 0 })
    expect(fitView({ width: 0, height: 0 }, { width: 800, height: 600 })).toEqual({ zoom: 1, x: 0, y: 0 })
  })

  it('converte um ponto da tela em coordenadas do documento', () => {
    expect(screenToDoc({ zoom: 2, x: 100, y: 50 }, { x: 300, y: 250 })).toEqual({ x: 100, y: 100 })
  })
})
