export type Tool = 'hand' | 'rect' | 'lasso' | 'brush' | 'eraser' | 'zoom'

/** Como uma nova seleção se combina com a existente. */
export type SelectionMode = 'replace' | 'add' | 'subtract'

export type EntryKind = 'open' | 'generate' | 'edit' | 'region' | 'rembg' | 'upscale' | 'layer'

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

/**
 * Camada sobreposta à imagem principal. Coordenadas e tamanho em pixels do documento.
 * Pode ser movida sem alterar o fundo (quando não está bloqueada).
 */
export interface Layer {
  id: string
  name: string
  blob: Blob
  width: number
  height: number
  x: number
  y: number
  visible: boolean
  /** Opacidade de 0 a 1 (padrão 1). */
  opacity: number
  /** Camada bloqueada: não move nem exclui sem desbloquear. */
  locked: boolean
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
  /** Camadas acima da imagem principal, de baixo para cima. */
  layers?: Layer[]
  /** Se a imagem principal está visível (padrão true). */
  baseVisible?: boolean
}

/** Zoom e posição da imagem na área de trabalho (em pixels de tela). */
export interface ViewState {
  zoom: number
  x: number
  y: number
}
