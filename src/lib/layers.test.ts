import { describe, expect, it } from 'vitest'
import { cloneLayers, hitTestLayer, moveLayerInStack, normalizeLayer, reorderLayers } from './layers.ts'
import type { Layer } from '../types/editor.ts'

function layer(partial: Partial<Layer> & Pick<Layer, 'id' | 'name'>): Layer {
  return normalizeLayer({
    blob: new Blob(),
    width: 10,
    height: 10,
    x: 0,
    y: 0,
    visible: true,
    ...partial,
  })
}

describe('camadas', () => {
  it('clona a lista sem compartilhar o array e preenche opacity/locked', () => {
    const layers = [{ id: 'a', name: 'A', blob: new Blob(), width: 1, height: 1, x: 0, y: 0, visible: true }]
    const copy = cloneLayers(layers as Layer[])
    expect(copy[0]).toMatchObject({ opacity: 1, locked: false })
    expect(copy).not.toBe(layers)
    copy[0].x = 9
    expect(layers[0].x).toBe(0)
  })

  it('hit-test escolhe a camada de cima', () => {
    const layers = [
      layer({ id: 'back', name: 'B', width: 20, height: 20 }),
      layer({ id: 'front', name: 'F', width: 10, height: 10, x: 5, y: 5 }),
    ]
    expect(hitTestLayer(layers, { x: 6, y: 6 })?.id).toBe('front')
    expect(hitTestLayer(layers, { x: 1, y: 1 })?.id).toBe('back')
    expect(hitTestLayer(layers, { x: 100, y: 100 })).toBeUndefined()
  })

  it('ignora camadas ocultas no hit-test', () => {
    const layers = [
      layer({ id: 'back', name: 'B', width: 20, height: 20 }),
      layer({ id: 'front', name: 'F', width: 10, height: 10, x: 5, y: 5, visible: false }),
    ]
    expect(hitTestLayer(layers, { x: 6, y: 6 })?.id).toBe('back')
  })

  it('move a camada na pilha', () => {
    const layers = [layer({ id: 'a', name: 'A' }), layer({ id: 'b', name: 'B' }), layer({ id: 'c', name: 'C' })]
    expect(moveLayerInStack(layers, 'a', 'up')?.map((item) => item.id)).toEqual(['b', 'a', 'c'])
    expect(moveLayerInStack(layers, 'c', 'down')?.map((item) => item.id)).toEqual(['a', 'c', 'b'])
    expect(moveLayerInStack(layers, 'c', 'up')).toBeNull()
    expect(moveLayerInStack(layers, 'a', 'down')).toBeNull()
  })

  it('reordena por índice', () => {
    const layers = [layer({ id: 'a', name: 'A' }), layer({ id: 'b', name: 'B' }), layer({ id: 'c', name: 'C' })]
    expect(reorderLayers(layers, 0, 2)?.map((item) => item.id)).toEqual(['b', 'c', 'a'])
    expect(reorderLayers(layers, 1, 1)).toBeNull()
  })
})
