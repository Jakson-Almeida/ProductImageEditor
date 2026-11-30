export type Tool = 'hand' | 'rect' | 'lasso' | 'brush' | 'eraser' | 'zoom'

/** Como uma nova seleção se combina com a existente. */
export type SelectionMode = 'replace' | 'add' | 'subtract'

export type EntryKind = 'open' | 'generate' | 'edit' | 'region'

export interface Size {
  width: number
  height: number
}

export interface Bounds extends Size {
  x: number
  y: number
}

export interface Point {
  x: number
  y: number
}

/** Um estado da imagem no histórico de edições. */
export interface HistoryEntry {
  id: string
  kind: EntryKind
  label: string
  blob: Blob
  width: number
  height: number
  /** Miniatura como data URL. */
  thumb: string
  createdAt: number
  prompt?: string
  model?: string
  cost?: number
}

/** Zoom e posição da imagem na área de trabalho (em pixels de tela). */
export interface ViewState {
  zoom: number
  x: number
  y: number
}
