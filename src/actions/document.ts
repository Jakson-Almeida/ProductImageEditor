import { baseName } from '../lib/files.ts'
import { cacheBitmap, clearBitmaps, decodeImage, dropBitmaps, getBitmap, makeThumbnail } from '../lib/image.ts'
import { cloneLayers, thumbnailForEntry } from '../lib/layers.ts'
import { discardMask, getMaskCanvas, prepareMask } from '../lib/selection.ts'
import {
  DEFAULT_DOC_NAME,
  fitToScreen,
  getDocSize,
  notifyError,
  selectCurrentEntry,
  useEditor,
} from '../store/editor.ts'
import { emptyHistory, jumpHistory, pushHistory, redoHistory, undoHistory } from '../store/history.ts'
import type { HistoryEntry, Layer, Size } from '../types/editor.ts'
import { commitSelection } from './selection.ts'

const get = useEditor.getState
const set = useEditor.setState

export type EntryMeta = Pick<HistoryEntry, 'kind' | 'label' | 'prompt' | 'model' | 'cost'>

function sameSize(a: Size | null, b: Size | null): boolean {
  return Boolean(a && b && a.width === b.width && a.height === b.height)
}

/** A máscara acompanha o tamanho do documento; se ele muda, a seleção deixa de valer. */
function syncMaskToDoc(size: Size) {
  const current = getMaskCanvas()
  if (current && current.width === size.width && current.height === size.height) return
  prepareMask(size)
  commitSelection()
}

let displayToken = 0

function pruneActiveLayer(layers: readonly Layer[] | undefined) {
  const active = get().activeLayerId
  if (active && !layers?.some((layer) => layer.id === active)) set({ activeLayerId: null })
}

/** Depois de navegar no histórico, decodifica a imagem atual e só então troca o que está na tela. */
async function syncDisplay(previousSize: Size | null) {
  const token = ++displayToken
  const entry = selectCurrentEntry(get())
  if (!entry) {
    set({ displayedId: null, activeLayerId: null })
    return
  }
  pruneActiveLayer(entry.layers)
  syncMaskToDoc(entry)
  if (!sameSize(previousSize, entry)) fitToScreen(1)
  try {
    await getBitmap(entry)
    for (const layer of entry.layers ?? []) await getBitmap(layer)
  } catch (error) {
    notifyError(error)
    return
  }
  if (token === displayToken) set({ displayedId: entry.id })
}

export interface PushImageOptions {
  /** Camadas do novo estado. Por omissão, herda as do estado atual. */
  layers?: Layer[] | 'keep' | 'clear'
  /** Qual camada fica selecionada depois. */
  activeLayerId?: string | null
  /** Visibilidade da imagem principal; por omissão herda (ou true em open/generate). */
  baseVisible?: boolean
}

function resolveLayers(option: PushImageOptions['layers']): Layer[] | undefined {
  if (option === 'clear') return undefined
  if (Array.isArray(option)) return option.length > 0 ? option : undefined
  const current = selectCurrentEntry(get())
  const kept = cloneLayers(current?.layers)
  return kept.length > 0 ? kept : undefined
}

function resolveBaseVisible(meta: EntryMeta, option: boolean | undefined): boolean | undefined {
  if (typeof option === 'boolean') return option ? undefined : false
  if (meta.kind === 'open' || meta.kind === 'generate') return undefined
  const current = selectCurrentEntry(get())
  return current?.baseVisible === false ? false : undefined
}

/** Acrescenta um novo estado da imagem ao histórico e passa a exibi-lo. */
export async function pushImage(
  blob: Blob,
  meta: EntryMeta,
  options: PushImageOptions = {},
): Promise<HistoryEntry> {
  const bitmap = await decodeImage(blob)
  const layers = resolveLayers(options.layers ?? (meta.kind === 'open' || meta.kind === 'generate' ? 'clear' : 'keep'))
  const baseVisible = resolveBaseVisible(meta, options.baseVisible)
  const entry: HistoryEntry = {
    ...meta,
    id: crypto.randomUUID(),
    blob,
    width: bitmap.width,
    height: bitmap.height,
    thumb: makeThumbnail(bitmap, bitmap),
    createdAt: Date.now(),
    layers,
    ...(baseVisible === false ? { baseVisible: false } : {}),
  }
  if (layers?.length || baseVisible === false) entry.thumb = await thumbnailForEntry(entry)
  cacheBitmap(entry.id, bitmap)
  for (const layer of layers ?? []) await getBitmap(layer)

  const previousSize = getDocSize()
  const { state: history, dropped } = pushHistory(get().history, entry)
  // Camadas podem reaparecer em estados seguintes com o mesmo id: só libera o que não ficou.
  const stillUsed = new Set(
    history.entries.flatMap((item) => [item.id, ...(item.layers?.map((layer) => layer.id) ?? [])]),
  )
  dropBitmaps(
    dropped
      .flatMap((item) => [item.id, ...(item.layers?.map((layer) => layer.id) ?? [])])
      .filter((id) => !stillUsed.has(id)),
  )
  displayToken++
  set({
    history,
    displayedId: entry.id,
    dirty: true,
    activeLayerId: options.activeLayerId === undefined ? get().activeLayerId : options.activeLayerId,
  })
  pruneActiveLayer(entry.layers)
  syncMaskToDoc(entry)
  if (!sameSize(previousSize, entry)) fitToScreen(1)
  return entry
}

/**
 * Atualiza só as camadas do estado atual (movimentação, visibilidade, exclusão),
 * gerando um novo ponto no histórico com a mesma imagem principal.
 */
export async function pushLayerChange(
  layers: Layer[],
  label: string,
  activeLayerId?: string | null,
  options: Pick<PushImageOptions, 'baseVisible'> = {},
) {
  const current = selectCurrentEntry(get())
  if (!current) return
  await pushImage(current.blob, { kind: 'layer', label }, {
    layers,
    activeLayerId: activeLayerId === undefined ? get().activeLayerId : activeLayerId,
    ...options,
  })
}

export async function openImageFile(file: File) {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" não é uma imagem.`)
  }
  const state = get()
  const untitled = state.history.entries.length === 0 && state.docName === DEFAULT_DOC_NAME
  // Copia os bytes para a memória: o projeto não pode depender de o arquivo continuar no disco.
  const blob = new Blob([await file.arrayBuffer()], { type: file.type })
  await pushImage(blob, { kind: 'open', label: `Abrir ${file.name || 'imagem'}` }, { layers: 'clear', activeLayerId: null })
  if (untitled && file.name) set({ docName: baseName(file.name) })
}

export function undo() {
  const previousSize = getDocSize()
  const history = undoHistory(get().history)
  if (history === get().history) return
  set({ history, dirty: true })
  void syncDisplay(previousSize)
}

export function redo() {
  const previousSize = getDocSize()
  const history = redoHistory(get().history)
  if (history === get().history) return
  set({ history, dirty: true })
  void syncDisplay(previousSize)
}

export function jumpTo(index: number) {
  const previousSize = getDocSize()
  const history = jumpHistory(get().history, index)
  if (history === get().history) return
  set({ history, dirty: true })
  void syncDisplay(previousSize)
}

/** Substitui todo o documento (novo projeto, projeto aberto ou restaurado). */
export async function replaceDocument(next: {
  docName: string
  entries: HistoryEntry[]
  index: number
  projectFileName?: string | null
  dirty?: boolean
}) {
  clearBitmaps()
  discardMask()
  displayToken++
  const index = next.entries.length === 0 ? -1 : Math.min(Math.max(next.index, 0), next.entries.length - 1)
  set({
    docName: next.docName || DEFAULT_DOC_NAME,
    history: next.entries.length === 0 ? emptyHistory() : { entries: next.entries, index },
    displayedId: null,
    selection: null,
    maskVersion: get().maskVersion + 1,
    projectFileName: next.projectFileName ?? null,
    dirty: next.dirty ?? false,
    activeLayerId: null,
    // Sem imagem, a barra de status volta a mostrar 100%.
    ...(next.entries.length === 0 ? { view: { zoom: 1, x: 0, y: 0 } } : {}),
  })
  await syncDisplay(null)
}

export function newProject() {
  return replaceDocument({ docName: DEFAULT_DOC_NAME, entries: [], index: -1 })
}
