import { cloneLayers, findLayer } from '../lib/layers.ts'
import { notify, selectCurrentEntry, setActiveLayer, setLayerDrag, useEditor } from '../store/editor.ts'
import type { Layer } from '../types/editor.ts'
import { pushLayerChange } from './document.ts'

const get = useEditor.getState

export function selectLayer(id: string | null) {
  setActiveLayer(id)
}

export async function toggleLayerVisible(id: string) {
  const entry = selectCurrentEntry(get())
  const layer = findLayer(entry?.layers, id)
  if (!entry || !layer) return
  const layers = cloneLayers(entry.layers).map((item) =>
    item.id === id ? { ...item, visible: !item.visible } : item,
  )
  await pushLayerChange(layers, layer.visible ? `Ocultar camada: ${layer.name}` : `Mostrar camada: ${layer.name}`, id)
}

export async function deleteLayer(id: string) {
  const entry = selectCurrentEntry(get())
  if (!entry?.layers?.some((layer) => layer.id === id)) return
  const removed = entry.layers.find((layer) => layer.id === id)
  const layers = cloneLayers(entry.layers).filter((layer) => layer.id !== id)
  await pushLayerChange(layers, `Excluir camada: ${removed?.name ?? 'camada'}`, null)
  notify('Camada excluída.')
}

export function beginLayerDrag(id: string) {
  setActiveLayer(id)
  setLayerDrag({ id, dx: 0, dy: 0 })
}

export function updateLayerDrag(dx: number, dy: number) {
  const drag = get().layerDrag
  if (!drag) return
  setLayerDrag({ ...drag, dx, dy })
}

export async function endLayerDrag() {
  const state = get()
  const drag = state.layerDrag
  const entry = selectCurrentEntry(state)
  setLayerDrag(null)
  if (!drag || !entry || (drag.dx === 0 && drag.dy === 0)) return
  const layers = cloneLayers(entry.layers).map((layer) =>
    layer.id === drag.id
      ? { ...layer, x: Math.round(layer.x + drag.dx), y: Math.round(layer.y + drag.dy) }
      : layer,
  ) as Layer[]
  await pushLayerChange(layers, 'Mover camada', drag.id)
}
