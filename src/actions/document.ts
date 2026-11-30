import { baseName } from '../lib/files.ts'
import { cacheBitmap, clearBitmaps, decodeImage, dropBitmaps, getBitmap, makeThumbnail } from '../lib/image.ts'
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
import type { HistoryEntry, Size } from '../types/editor.ts'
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

/** Depois de navegar no histórico, decodifica a imagem atual e só então troca o que está na tela. */
async function syncDisplay(previousSize: Size | null) {
  const token = ++displayToken
  const entry = selectCurrentEntry(get())
  if (!entry) {
    set({ displayedId: null })
    return
  }
  syncMaskToDoc(entry)
  if (!sameSize(previousSize, entry)) fitToScreen(1)
  try {
    await getBitmap(entry)
  } catch (error) {
    notifyError(error)
    return
  }
  if (token === displayToken) set({ displayedId: entry.id })
}

/** Acrescenta um novo estado da imagem ao histórico e passa a exibi-lo. */
export async function pushImage(blob: Blob, meta: EntryMeta): Promise<HistoryEntry> {
  const bitmap = await decodeImage(blob)
  const entry: HistoryEntry = {
    ...meta,
    id: crypto.randomUUID(),
    blob,
    width: bitmap.width,
    height: bitmap.height,
    thumb: makeThumbnail(bitmap, bitmap),
    createdAt: Date.now(),
  }
  cacheBitmap(entry.id, bitmap)

  const previousSize = getDocSize()
  const { state: history, dropped } = pushHistory(get().history, entry)
  dropBitmaps(dropped.map((item) => item.id))
  displayToken++
  set({ history, displayedId: entry.id, dirty: true })
  syncMaskToDoc(entry)
  if (!sameSize(previousSize, entry)) fitToScreen(1)
  return entry
}

export async function openImageFile(file: File) {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" não é uma imagem.`)
  }
  const state = get()
  const untitled = state.history.entries.length === 0 && state.docName === DEFAULT_DOC_NAME
  // Copia os bytes para a memória: o projeto não pode depender de o arquivo continuar no disco.
  const blob = new Blob([await file.arrayBuffer()], { type: file.type })
  await pushImage(blob, { kind: 'open', label: `Abrir ${file.name || 'imagem'}` })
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
    // Sem imagem, a barra de status volta a mostrar 100%.
    ...(next.entries.length === 0 ? { view: { zoom: 1, x: 0, y: 0 } } : {}),
  })
  await syncDisplay(null)
}

export function newProject() {
  return replaceDocument({ docName: DEFAULT_DOC_NAME, entries: [], index: -1 })
}
