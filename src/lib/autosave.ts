import { clear, createStore, delMany, get, getMany, keys, setMany } from 'idb-keyval'
import type { HistoryEntry, Layer } from '../types/editor.ts'

/*
 * Salvamento automático no IndexedDB do navegador. Cada imagem do histórico é
 * gravada uma única vez, em uma chave própria; a cada alteração só o manifesto
 * (e a seleção) são regravados. Camadas usam a chave layer:{id}.
 */

const store = createStore('ai-studio', 'autosave')
const MANIFEST_KEY = 'manifest'
const SELECTION_KEY = 'selection'
const IMAGE_PREFIX = 'image:'
const LAYER_PREFIX = 'layer:'
const AUTOSAVE_VERSION = 2

export interface AutosaveSnapshot {
  name: string
  index: number
  entries: HistoryEntry[]
  /** PNG da máscara de seleção, ou null sem seleção. */
  selection: Blob | null
  projectFileName: string | null
  dirty: boolean
}

interface AutosaveLayerMeta {
  id: string
  name: string
  width: number
  height: number
  x: number
  y: number
  visible: boolean
  opacity?: number
  locked?: boolean
}

interface AutosaveEntryMeta extends Omit<HistoryEntry, 'blob' | 'layers'> {
  layers?: AutosaveLayerMeta[]
}

interface AutosaveManifest {
  version: number
  name: string
  index: number
  savedAt: number
  projectFileName: string | null
  dirty: boolean
  hasSelection: boolean
  entries: AutosaveEntryMeta[]
}

/** Ids das imagens e camadas que já estão gravadas. */
let savedImageIds = new Set<string>()
let savedLayerIds = new Set<string>()

function layerIdsOf(entries: readonly HistoryEntry[]): string[] {
  return entries.flatMap((entry) => entry.layers?.map((layer) => layer.id) ?? [])
}

export async function writeAutosave(snapshot: AutosaveSnapshot): Promise<number> {
  const savedAt = Date.now()
  const manifest: AutosaveManifest = {
    version: AUTOSAVE_VERSION,
    name: snapshot.name,
    index: snapshot.index,
    savedAt,
    projectFileName: snapshot.projectFileName,
    dirty: snapshot.dirty,
    hasSelection: snapshot.selection !== null,
    entries: snapshot.entries.map(({ blob: _blob, layers, ...meta }) => ({
      ...meta,
      layers: layers?.map(({ blob: _layerBlob, ...layer }) => layer),
    })),
  }
  const freshImages = snapshot.entries.filter((entry) => !savedImageIds.has(entry.id))
  const allLayers = snapshot.entries.flatMap((entry) => entry.layers ?? [])
  const freshLayers = allLayers.filter((layer) => !savedLayerIds.has(layer.id))

  await setMany(
    [
      ...freshImages.map((entry): [IDBValidKey, unknown] => [IMAGE_PREFIX + entry.id, entry.blob]),
      ...freshLayers.map((layer): [IDBValidKey, unknown] => [LAYER_PREFIX + layer.id, layer.blob]),
      [SELECTION_KEY, snapshot.selection],
      [MANIFEST_KEY, manifest],
    ],
    store,
  )

  const keepImages = new Set(snapshot.entries.map((entry) => entry.id))
  const keepLayers = new Set(allLayers.map((layer) => layer.id))
  const staleImages = [...savedImageIds].filter((id) => !keepImages.has(id))
  const staleLayers = [...savedLayerIds].filter((id) => !keepLayers.has(id))
  if (staleImages.length > 0) await delMany(staleImages.map((id) => IMAGE_PREFIX + id), store)
  if (staleLayers.length > 0) await delMany(staleLayers.map((id) => LAYER_PREFIX + id), store)
  savedImageIds = keepImages
  savedLayerIds = keepLayers
  return savedAt
}

export async function readAutosave(): Promise<(AutosaveSnapshot & { savedAt: number }) | null> {
  const manifest = await get<AutosaveManifest>(MANIFEST_KEY, store)
  if (!manifest || (manifest.version !== 1 && manifest.version !== AUTOSAVE_VERSION) || !Array.isArray(manifest.entries)) {
    return null
  }

  const blobs = await getMany<unknown>(manifest.entries.map((entry) => IMAGE_PREFIX + entry.id), store)
  const layerIdList = manifest.entries.flatMap((entry) => entry.layers?.map((layer) => layer.id) ?? [])
  const layerBlobs = await getMany<unknown>(layerIdList.map((id) => LAYER_PREFIX + id), store)
  const layerBlobById = new Map<string, Blob>()
  layerIdList.forEach((id, index) => {
    const blob = layerBlobs[index]
    if (blob instanceof Blob) layerBlobById.set(id, blob)
  })

  const entries: HistoryEntry[] = []
  let index = manifest.index
  manifest.entries.forEach((meta, position) => {
    const blob = blobs[position]
    if (!(blob instanceof Blob)) {
      if (position <= manifest.index) index--
      return
    }
    const layers: Layer[] | undefined = meta.layers
      ?.map((layer) => {
        const layerBlob = layerBlobById.get(layer.id)
        if (!layerBlob) return null
        return {
          ...layer,
          opacity: typeof layer.opacity === 'number' ? layer.opacity : 1,
          locked: Boolean(layer.locked),
          blob: layerBlob,
        }
      })
      .filter((layer): layer is Layer => layer !== null)
    entries.push({
      ...meta,
      blob,
      layers: layers && layers.length > 0 ? layers : undefined,
    })
  })
  const selection = manifest.hasSelection ? await get<unknown>(SELECTION_KEY, store) : null

  savedImageIds = new Set(entries.map((entry) => entry.id))
  savedLayerIds = new Set(layerIdsOf(entries))
  const orphans = (await keys(store)).filter((key) => {
    if (typeof key !== 'string') return false
    if (key.startsWith(IMAGE_PREFIX)) return !savedImageIds.has(key.slice(IMAGE_PREFIX.length))
    if (key.startsWith(LAYER_PREFIX)) return !savedLayerIds.has(key.slice(LAYER_PREFIX.length))
    return false
  })
  if (orphans.length > 0) await delMany(orphans, store)

  return {
    name: manifest.name,
    index: entries.length === 0 ? -1 : Math.min(entries.length - 1, Math.max(0, index)),
    entries,
    selection: selection instanceof Blob ? selection : null,
    projectFileName: manifest.projectFileName ?? null,
    dirty: manifest.dirty ?? true,
    savedAt: manifest.savedAt,
  }
}

export async function clearAutosave() {
  savedImageIds = new Set()
  savedLayerIds = new Set()
  await clear(store)
}
