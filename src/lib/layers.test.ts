import { describe, expect, it } from 'vitest'
import { cloneLayers, hitTestLayer } from './layers.ts'

describe('camadas', () => {
  it('clona a lista sem compartilhar o array', () => {
    const layers = [{ id: 'a', name: 'A', blob: new Blob(), width: 1, height: 1, x: 0, y: 0, visible: true }]
    const copy = cloneLayers(layers)
    expect(copy).toEqual(layers)
    expect(copy).not.toBe(layers)
    copy[0].x = 9
    expect(layers[0].x).toBe(0)
  })

  it('hit-test escolhe a camada de cima', () => {
    const layers = [
      { id: 'back', name: 'B', blob: new Blob(), width: 20, height: 20, x: 0, y: 0, visible: true },
      { id: 'front', name: 'F', blob: new Blob(), width: 10, height: 10, x: 5, y: 5, visible: true },
    ]
    expect(hitTestLayer(layers, { x: 6, y: 6 })?.id).toBe('front')
    expect(hitTestLayer(layers, { x: 1, y: 1 })?.id).toBe('back')
    expect(hitTestLayer(layers, { x: 100, y: 100 })).toBeUndefined()
  })

  it('ignora camadas ocultas no hit-test', () => {
    const layers = [
      { id: 'back', name: 'B', blob: new Blob(), width: 20, height: 20, x: 0, y: 0, visible: true },
      { id: 'front', name: 'F', blob: new Blob(), width: 10, height: 10, x: 5, y: 5, visible: false },
    ]
    expect(hitTestLayer(layers, { x: 6, y: 6 })?.id).toBe('back')
  })
})
