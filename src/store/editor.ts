import { create } from 'zustand'
import { fitView, stepZoom, zoomAt } from '../lib/view.ts'
import type { Bounds, HistoryEntry, Point, Size, Tool, ViewState } from '../types/editor.ts'
import { currentEntry, emptyHistory, type HistoryState } from './history.ts'

export type DialogName = 'settings' | 'export' | 'generate' | 'shortcuts' | 'about' | 'rembg' | 'upscale'
export type SettingsTab = 'models' | 'usage'

export interface Toast {
  id: number
  kind: 'info' | 'success' | 'error'
  message: string
}

export interface BusyState {
  label: string
  startedAt: number
}

export interface EditorState {
  /** O projeto da última visita já foi restaurado (ou não havia nenhum). */
  ready: boolean
  /** Nome do projeto (sem extensão). */
  docName: string
  history: HistoryState<HistoryEntry>
  /** Entrada cujo bitmap está pronto e desenhado na tela. */
  displayedId: string | null
  tool: Tool
  brushSize: number
  view: ViewState
  /** Tamanho da área de trabalho, em pixels de tela. */
  viewport: Size
  /** Incrementado sempre que a máscara de seleção muda. */
  maskVersion: number
  /** Caixa que envolve a seleção, ou null sem seleção. */
  selection: Bounds | null
  dialog: DialogName | null
  settingsTab: SettingsTab
  toasts: Toast[]
  /** Geração em andamento. */
  busy: BusyState | null
  /** Há alterações ainda não gravadas em um arquivo de projeto. */
  dirty: boolean
  /** Nome do arquivo .aistudio vinculado, quando existe. */
  projectFileName: string | null
  autosavedAt: number | null
  /**
   * Camada ativa para mover/ocultar. `null` = imagem principal.
   * O id é da camada no estado atual do histórico.
   */
  activeLayerId: string | null
  /** Deslocamento temporário enquanto a camada ativa é arrastada. */
  layerDrag: { id: string; dx: number; dy: number } | null
}

export const DEFAULT_DOC_NAME = 'Sem título'
export const MIN_BRUSH = 2
export const MAX_BRUSH = 400

export const useEditor = create<EditorState>(() => ({
  ready: false,
  docName: DEFAULT_DOC_NAME,
  history: emptyHistory<HistoryEntry>(),
  displayedId: null,
  tool: 'rect',
  brushSize: 30,
  view: { zoom: 1, x: 0, y: 0 },
  viewport: { width: 0, height: 0 },
  maskVersion: 0,
  selection: null,
  dialog: null,
  settingsTab: 'models',
  toasts: [],
  busy: null,
  dirty: false,
  projectFileName: null,
  autosavedAt: null,
  activeLayerId: null,
  layerDrag: null,
}))

export function setActiveLayer(id: string | null) {
  set({ activeLayerId: id, layerDrag: null })
}

export function setLayerDrag(layerDrag: EditorState['layerDrag']) {
  set({ layerDrag })
}

const get = useEditor.getState
const set = useEditor.setState

/* Seletores */

export function selectCurrentEntry(state: EditorState): HistoryEntry | undefined {
  return currentEntry(state.history)
}

export function selectDocSize(state: EditorState): Size | null {
  const entry = currentEntry(state.history)
  return entry ? { width: entry.width, height: entry.height } : null
}

export function getDocSize(): Size | null {
  return selectDocSize(get())
}

/* Ferramentas */

export function setTool(tool: Tool) {
  set({ tool })
}

export function setBrushSize(size: number) {
  set({ brushSize: Math.round(Math.min(MAX_BRUSH, Math.max(MIN_BRUSH, size))) })
}

/* Visualização */

export function setViewport(viewport: Size) {
  const previous = get().viewport
  if (previous.width === viewport.width && previous.height === viewport.height) return
  set({ viewport })
  // Na primeira medição (ou ao restaurar um projeto) a imagem ainda não foi enquadrada.
  if (previous.width === 0 || previous.height === 0) fitToScreen(1)
}

export function setView(view: ViewState) {
  set({ view })
}

export function panBy(dx: number, dy: number) {
  const { view } = get()
  set({ view: { ...view, x: view.x + dx, y: view.y + dy } })
}

function viewportCenter(): Point {
  const { viewport } = get()
  return { x: viewport.width / 2, y: viewport.height / 2 }
}

export function setZoom(zoom: number, anchor: Point = viewportCenter()) {
  set({ view: zoomAt(get().view, zoom, anchor) })
}

export function zoomIn(anchor?: Point) {
  setZoom(stepZoom(get().view.zoom, 1), anchor)
}

export function zoomOut(anchor?: Point) {
  setZoom(stepZoom(get().view.zoom, -1), anchor)
}

/** Enquadra o documento. `maxZoom` 1 evita ampliar imagens pequenas ao abrir. */
export function fitToScreen(maxZoom = 8) {
  const doc = getDocSize()
  if (!doc) return
  set({ view: fitView(doc, get().viewport, 32, maxZoom) })
}

/* Diálogos e avisos */

export function openDialog(dialog: DialogName) {
  set({ dialog })
}

export function openSettings(tab: SettingsTab = 'models') {
  set({ dialog: 'settings', settingsTab: tab })
}

export function closeDialog() {
  set({ dialog: null })
}

let toastId = 0

export function notify(message: string, kind: Toast['kind'] = 'info') {
  const id = ++toastId
  set({ toasts: [...get().toasts.slice(-3), { id, kind, message }] })
  window.setTimeout(() => dismissToast(id), kind === 'error' ? 9000 : 4500)
}

export function notifyError(error: unknown) {
  notify(error instanceof Error && error.message ? error.message : 'Ocorreu um erro inesperado.', 'error')
}

export function dismissToast(id: number) {
  set({ toasts: get().toasts.filter((toast) => toast.id !== id) })
}
