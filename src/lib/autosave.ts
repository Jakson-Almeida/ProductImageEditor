import { clear, createStore, delMany, get, getMany, keys, setMany } from 'idb-keyval'
import type { HistoryEntry } from '../types/editor.ts'

/*
 * Salvamento automático no IndexedDB do navegador. Cada imagem do histórico é
 * gravada uma única vez, em uma chave própria; a cada alteração só o manifesto
 * (e a seleção) são regravados.
 */

const store = createStore('ai-studio', 'autosave')
const MANIFEST_KEY = 'manifest'
const SELECTION_KEY = 'selection'
const IMAGE_PREFIX = 'image:'
const AUTOSAVE_VERSION = 1

export interface AutosaveSnapshot {
  name: string
  index: number
  entries: HistoryEntry[]
  /** PNG da máscara de seleção, ou null sem seleção. */
  selection: Blob | null
  projectFileName: string | null
  dirty: boolean
}

interface AutosaveManifest {
  version: number
  name: string
  index: number
  savedAt: number
  projectFileName: string | null
  dirty: boolean
  hasSelection: boolean
  entries: Array<Omit<HistoryEntry, 'blob'>>
}

/** Ids das imagens que já estão gravadas. */
let savedIds = new Set<string>()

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
    entries: snapshot.entries.map(({ blob: _blob, ...meta }) => meta),
  }
  const fresh = snapshot.entries.filter((entry) => !savedIds.has(entry.id))
  await setMany(
    [
      ...fresh.map((entry): [IDBValidKey, unknown] => [IMAGE_PREFIX + entry.id, entry.blob]),
      [SELECTION_KEY, snapshot.selection],
      [MANIFEST_KEY, manifest],
    ],
    store,
  )

  const keep = new Set(snapshot.entries.map((entry) => entry.id))
  const stale = [...savedIds].filter((id) => !keep.has(id))
  if (stale.length > 0) await delMany(stale.map((id) => IMAGE_PREFIX + id), store)
  savedIds = keep
  return savedAt
}

export async function readAutosave(): Promise<(AutosaveSnapshot & { savedAt: number }) | null> {
  const manifest = await get<AutosaveManifest>(MANIFEST_KEY, store)
  if (!manifest || manifest.version !== AUTOSAVE_VERSION || !Array.isArray(manifest.entries)) return null

  const blobs = await getMany<unknown>(manifest.entries.map((entry) => IMAGE_PREFIX + entry.id), store)
  const entries: HistoryEntry[] = []
  let index = manifest.index
  manifest.entries.forEach((meta, position) => {
    const blob = blobs[position]
    if (blob instanceof Blob) entries.push({ ...meta, blob })
    else if (position <= manifest.index) index-- // imagem perdida: os estados seguintes recuam uma posição
  })
  const selection = manifest.hasSelection ? await get<unknown>(SELECTION_KEY, store) : null

  // Remove imagens que ficaram sem dono (por exemplo, de uma gravação interrompida).
  savedIds = new Set(entries.map((entry) => entry.id))
  const orphans = (await keys(store)).filter(
    (key) => typeof key === 'string' && key.startsWith(IMAGE_PREFIX) && !savedIds.has(key.slice(IMAGE_PREFIX.length)),
  )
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
  savedIds = new Set()
  await clear(store)
}
