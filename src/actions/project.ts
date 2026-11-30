import { readAutosave, writeAutosave } from '../lib/autosave.ts'
import {
  baseName,
  downloadBlob,
  isAbortError,
  pickers,
  pickFile,
  safeFileName,
  writeToHandle,
  type PickerType,
} from '../lib/files.ts'
import { packProject, PROJECT_EXTENSION, unpackProject, type ProjectImage } from '../lib/projectFile.ts'
import { maskFromBlob, maskToBlob } from '../lib/selection.ts'
import { notify, selectCurrentEntry, useEditor } from '../store/editor.ts'
import type { HistoryEntry } from '../types/editor.ts'
import { replaceDocument } from './document.ts'
import { commitSelection } from './selection.ts'

const PROJECT_TYPE: PickerType = {
  description: 'Projeto do AI Studio',
  accept: { 'application/vnd.aistudio.project+zip': [PROJECT_EXTENSION] },
}

/** Arquivo em disco ao qual o projeto está vinculado; "Salvar" regrava nele. */
let fileHandle: FileSystemFileHandle | null = null

export function forgetProjectFile() {
  fileHandle = null
}

export function isProjectFile(file: File): boolean {
  return file.name.toLowerCase().endsWith(PROJECT_EXTENSION)
}

/* Salvar e abrir o arquivo de projeto */

async function buildProjectBytes(): Promise<Uint8Array<ArrayBuffer>> {
  const state = useEditor.getState()
  const entries: ProjectImage[] = await Promise.all(
    state.history.entries.map(async ({ blob, layers, ...meta }) => ({
      ...meta,
      mediaType: blob.type || 'image/png',
      bytes: new Uint8Array(await blob.arrayBuffer()),
      layers: layers?.length
        ? await Promise.all(
            layers.map(async (layer) => ({
              id: layer.id,
              name: layer.name,
              width: layer.width,
              height: layer.height,
              x: layer.x,
              y: layer.y,
              visible: layer.visible,
              opacity: layer.opacity ?? 1,
              locked: Boolean(layer.locked),
              mediaType: layer.blob.type || 'image/png',
              bytes: new Uint8Array(await layer.blob.arrayBuffer()),
            })),
          )
        : undefined,
    })),
  )
  const selection = state.selection ? await maskToBlob() : null
  const packed = packProject({
    name: state.docName,
    currentIndex: state.history.index,
    entries,
    selection: selection ? new Uint8Array(await selection.arrayBuffer()) : null,
    savedAt: Date.now(),
  })
  return new Uint8Array(packed)
}

function hasContent(): boolean {
  if (useEditor.getState().history.entries.length > 0) return true
  notify('Ainda não há nada para salvar. Abra ou gere uma imagem primeiro.')
  return false
}

export async function saveProjectAs() {
  if (!hasContent()) return
  const suggestedName = `${safeFileName(useEditor.getState().docName, 'projeto')}${PROJECT_EXTENSION}`

  const { showSaveFilePicker } = pickers()
  if (showSaveFilePicker) {
    let handle: FileSystemFileHandle
    try {
      handle = await showSaveFilePicker({ suggestedName, types: [PROJECT_TYPE] })
    } catch (error) {
      if (isAbortError(error)) return
      throw error
    }
    await writeToHandle(handle, await buildProjectBytes())
    fileHandle = handle
    useEditor.setState({ projectFileName: handle.name, dirty: false })
    notify(`Projeto salvo em ${handle.name}.`, 'success')
    return
  }

  downloadBlob(new Blob([await buildProjectBytes()], { type: 'application/zip' }), suggestedName)
  useEditor.setState({ projectFileName: suggestedName, dirty: false })
  notify(`Projeto baixado como ${suggestedName}.`, 'success')
}

export async function saveProject() {
  if (!hasContent()) return
  if (!fileHandle) return saveProjectAs()
  try {
    await writeToHandle(fileHandle, await buildProjectBytes())
  } catch (error) {
    if (isAbortError(error)) return
    // Permissão negada ou arquivo removido: escolhe o destino de novo.
    fileHandle = null
    return saveProjectAs()
  }
  useEditor.setState({ dirty: false })
  notify(`Projeto salvo em ${fileHandle.name}.`, 'success')
}

function confirmDiscard(): boolean {
  const { history, dirty } = useEditor.getState()
  if (history.entries.length === 0 || !dirty) return true
  return window.confirm('Abrir outro projeto? As alterações que não foram salvas em arquivo serão perdidas.')
}

export async function openProjectFile(file: File, handle: FileSystemFileHandle | null = null) {
  if (!confirmDiscard()) return
  const data = unpackProject(new Uint8Array(await file.arrayBuffer()))
  const entries: HistoryEntry[] = data.entries.map(({ bytes, mediaType, layers, ...meta }) => ({
    ...meta,
    blob: new Blob([new Uint8Array(bytes)], { type: mediaType }),
    layers: layers?.map((layer) => ({
      id: layer.id,
      name: layer.name,
      width: layer.width,
      height: layer.height,
      x: layer.x,
      y: layer.y,
      visible: layer.visible,
      opacity: layer.opacity ?? 1,
      locked: Boolean(layer.locked),
      blob: new Blob([new Uint8Array(layer.bytes)], { type: layer.mediaType }),
    })),
  }))
  await replaceDocument({
    docName: data.name || baseName(file.name),
    entries,
    index: data.currentIndex,
    projectFileName: file.name,
    dirty: false,
  })
  await restoreSelection(data.selection ? new Blob([new Uint8Array(data.selection)], { type: 'image/png' }) : null)
  fileHandle = handle
}

export async function pickAndOpenProject() {
  const { showOpenFilePicker } = pickers()
  if (showOpenFilePicker) {
    let handle: FileSystemFileHandle
    try {
      ;[handle] = await showOpenFilePicker({ types: [PROJECT_TYPE], multiple: false })
    } catch (error) {
      if (isAbortError(error)) return
      throw error
    }
    await openProjectFile(await handle.getFile(), handle)
    return
  }
  const file = await pickFile(PROJECT_EXTENSION)
  if (file) await openProjectFile(file)
}

async function restoreSelection(mask: Blob | null) {
  const entry = selectCurrentEntry(useEditor.getState())
  if (!mask || !entry) return
  try {
    await maskFromBlob(mask, entry)
    commitSelection()
  } catch {
    // Seleção ilegível: o projeto abre sem ela.
  }
}

/* Salvamento automático */

const AUTOSAVE_DELAY_MS = 700
let autosaveTimer = 0
let autosaveRunning = false
let autosavePending = false
let autosaveWarned = false

async function runAutosave() {
  if (autosaveRunning) {
    autosavePending = true
    return
  }
  autosaveRunning = true
  try {
    const state = useEditor.getState()
    const autosavedAt = await writeAutosave({
      name: state.docName,
      index: state.history.index,
      entries: state.history.entries,
      selection: state.selection ? await maskToBlob() : null,
      projectFileName: state.projectFileName,
      dirty: state.dirty,
    })
    useEditor.setState({ autosavedAt })
    autosaveWarned = false
  } catch {
    if (!autosaveWarned) {
      autosaveWarned = true
      notify(
        'Não foi possível salvar automaticamente neste navegador (talvez por falta de espaço). Salve o projeto em arquivo para não perder o trabalho.',
        'error',
      )
    }
  } finally {
    autosaveRunning = false
    if (autosavePending) {
      autosavePending = false
      void runAutosave()
    }
  }
}

/** Grava o projeto no navegador pouco depois de cada alteração. */
function startAutosave() {
  useEditor.subscribe((state, previous) => {
    if (
      state.history === previous.history &&
      state.docName === previous.docName &&
      state.maskVersion === previous.maskVersion &&
      state.projectFileName === previous.projectFileName &&
      state.dirty === previous.dirty
    ) {
      return
    }
    window.clearTimeout(autosaveTimer)
    autosaveTimer = window.setTimeout(() => {
      autosaveTimer = 0
      void runAutosave()
    }, AUTOSAVE_DELAY_MS)
  })
  // Ao sair da aba, grava na hora o que ainda estava aguardando.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !autosaveTimer) return
    window.clearTimeout(autosaveTimer)
    autosaveTimer = 0
    void runAutosave()
  })
}

let persistence: Promise<void> | null = null

/**
 * Restaura o projeto da última visita e, só depois, liga o salvamento automático
 * (para que um editor ainda vazio não sobrescreva o que estava salvo).
 */
export function initPersistence(): Promise<void> {
  persistence ??= restoreAutosave()
    .then(startAutosave)
    .finally(() => useEditor.setState({ ready: true }))
  return persistence
}

/** Reabre o projeto que estava em edição na última visita. */
async function restoreAutosave(): Promise<boolean> {
  let saved: Awaited<ReturnType<typeof readAutosave>>
  try {
    saved = await readAutosave()
  } catch {
    return false
  }
  if (!saved || saved.entries.length === 0) return false
  // Só restaura se nada foi aberto enquanto a leitura acontecia.
  if (useEditor.getState().history.entries.length > 0) return false
  await replaceDocument({
    docName: saved.name,
    entries: saved.entries,
    index: saved.index,
    projectFileName: saved.projectFileName,
    dirty: saved.dirty,
  })
  await restoreSelection(saved.selection)
  useEditor.setState({ autosavedAt: saved.savedAt })
  return true
}
