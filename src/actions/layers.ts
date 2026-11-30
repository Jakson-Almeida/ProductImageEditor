import {
  clampOpacity,
  cloneLayers,
  findLayer,
  flattenEntry,
  moveLayerInStack,
  normalizeLayer,
  reorderLayers,
} from '../lib/layers.ts'
import { canvasToBlob } from '../lib/image.ts'
import { notify, selectCurrentEntry, setActiveLayer, setLayerDrag, useEditor } from '../store/editor.ts'
import type { Layer } from '../types/editor.ts'
import { pushImage, pushLayerChange } from './document.ts'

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

/** Mostra ou oculta a imagem principal (não pode ser excluída). */
export async function toggleBaseVisible() {
  const entry = selectCurrentEntry(get())
  if (!entry) return
  const nextVisible = entry.baseVisible === false
  await pushLayerChange(
    cloneLayers(entry.layers),
    nextVisible ? 'Mostrar imagem principal' : 'Ocultar imagem principal',
    null,
    { baseVisible: nextVisible },
  )
}

/** Duplica a imagem principal como uma nova camada sobreposta. */
export async function duplicateBaseLayer() {
  const entry = selectCurrentEntry(get())
  if (!entry) return
  const copy = normalizeLayer({
    id: crypto.randomUUID(),
    name: 'Imagem principal cópia',
    blob: entry.blob,
    width: entry.width,
    height: entry.height,
    x: 0,
    y: 0,
    visible: true,
    opacity: 1,
    locked: false,
  })
  const layers = [...cloneLayers(entry.layers), copy]
  await pushLayerChange(layers, 'Duplicar imagem principal', copy.id)
  notify('Imagem principal duplicada como camada.')
}

export async function toggleLayerLocked(id: string) {
  const entry = selectCurrentEntry(get())
  const layer = findLayer(entry?.layers, id)
  if (!entry || !layer) return
  const layers = cloneLayers(entry.layers).map((item) =>
    item.id === id ? { ...item, locked: !item.locked } : item,
  )
  await pushLayerChange(layers, layer.locked ? `Desbloquear: ${layer.name}` : `Bloquear: ${layer.name}`, id)
}

export async function renameLayer(id: string, name: string) {
  const entry = selectCurrentEntry(get())
  const layer = findLayer(entry?.layers, id)
  const trimmed = name.trim()
  if (!entry || !layer || !trimmed || trimmed === layer.name) return
  const layers = cloneLayers(entry.layers).map((item) => (item.id === id ? { ...item, name: trimmed } : item))
  await pushLayerChange(layers, `Renomear camada: ${trimmed}`, id)
}

export async function setLayerOpacity(id: string, opacity: number) {
  const entry = selectCurrentEntry(get())
  const layer = findLayer(entry?.layers, id)
  const next = clampOpacity(opacity)
  if (!entry || !layer || Math.abs((layer.opacity ?? 1) - next) < 0.001) return
  const layers = cloneLayers(entry.layers).map((item) => (item.id === id ? { ...item, opacity: next } : item))
  await pushLayerChange(layers, `Opacidade: ${layer.name}`, id)
}

export async function deleteLayer(id: string) {
  const entry = selectCurrentEntry(get())
  const removed = findLayer(entry?.layers, id)
  if (!entry || !removed) return
  if (removed.locked) {
    notify('Desbloqueie a camada antes de excluir.', 'error')
    return
  }
  const layers = cloneLayers(entry.layers).filter((layer) => layer.id !== id)
  await pushLayerChange(layers, `Excluir camada: ${removed.name}`, null)
  notify('Camada excluída.')
}

export async function duplicateLayer(id: string) {
  const entry = selectCurrentEntry(get())
  const source = findLayer(entry?.layers, id)
  if (!entry || !source) return
  const copy = normalizeLayer({
    ...source,
    id: crypto.randomUUID(),
    name: `${source.name} cópia`,
    x: source.x + 12,
    y: source.y + 12,
    locked: false,
    blob: source.blob,
  })
  const layers = [...cloneLayers(entry.layers), copy]
  await pushLayerChange(layers, `Duplicar camada: ${source.name}`, copy.id)
  notify('Camada duplicada.')
}

/** `up` sobe na pilha (fica por cima); `down` desce (fica por baixo). */
export async function shiftLayerOrder(id: string, direction: 'up' | 'down') {
  const entry = selectCurrentEntry(get())
  if (!entry?.layers) return
  const next = moveLayerInStack(entry.layers, id, direction)
  if (!next) return
  await pushLayerChange(
    next,
    direction === 'up' ? 'Trazer camada para frente' : 'Enviar camada para trás',
    id,
  )
}

/** Índices no array interno (0 = base). A UI lista de cima para baixo. */
export async function reorderLayerByIndex(fromIndex: number, toIndex: number) {
  const entry = selectCurrentEntry(get())
  if (!entry?.layers) return
  const next = reorderLayers(entry.layers, fromIndex, toIndex)
  if (!next) return
  const moved = next[toIndex]
  await pushLayerChange(next, 'Reordenar camadas', moved?.id ?? get().activeLayerId)
}

/** Mescla a imagem principal e as camadas visíveis numa única imagem. */
export async function flattenLayers() {
  const entry = selectCurrentEntry(get())
  if (!entry) return
  const baseVisible = entry.baseVisible !== false
  const hasVisibleOverlay = entry.layers?.some((layer) => layer.visible)
  if (!baseVisible && !hasVisibleOverlay) {
    notify('Não há camadas visíveis para mesclar.')
    return
  }
  if (baseVisible && !hasVisibleOverlay) {
    notify('Não há camadas sobrepostas para mesclar.')
    return
  }
  const canvas = await flattenEntry(entry)
  const blob = await canvasToBlob(canvas, 'image/png')
  await pushImage(blob, { kind: 'layer', label: 'Mesclar camadas' }, { layers: 'clear', activeLayerId: null })
  notify('Camadas mescladas na imagem principal.', 'success')
}

export function beginLayerDrag(id: string) {
  const entry = selectCurrentEntry(get())
  const layer = findLayer(entry?.layers, id)
  if (!layer) return
  setActiveLayer(id)
  if (layer.locked) {
    notify('Camada bloqueada. Desbloqueie para mover.', 'info')
    return
  }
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

/** Desloca a camada ativa em pixels do documento (setas do teclado). */
export async function nudgeActiveLayer(dx: number, dy: number) {
  if (dx === 0 && dy === 0) return
  const state = get()
  const entry = selectCurrentEntry(state)
  const layer = findLayer(entry?.layers, state.activeLayerId)
  if (!entry || !layer) return
  if (layer.locked) {
    notify('Camada bloqueada. Desbloqueie para mover.', 'info')
    return
  }
  const layers = cloneLayers(entry.layers).map((item) =>
    item.id === layer.id ? { ...item, x: item.x + dx, y: item.y + dy } : item,
  )
  await pushLayerChange(layers, 'Mover camada', layer.id)
}
