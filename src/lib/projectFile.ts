import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import type { EntryKind } from '../types/editor.ts'

/*
 * Arquivo de projeto (.aistudio): um zip com
 *   manifest.json           nome, estado atual e a lista de estados do histórico
 *   images/0001.png         a imagem principal de cada estado
 *   layers/0001/01.png      camadas sobrepostas (quando existem)
 *   selection.png           a máscara de seleção, quando há seleção
 */

export const PROJECT_EXTENSION = '.aistudio'
export const PROJECT_FORMAT = 'ai-studio-project'
export const PROJECT_VERSION = 2

const MANIFEST_FILE = 'manifest.json'
const SELECTION_FILE = 'selection.png'
const ENTRY_KINDS: readonly EntryKind[] = ['open', 'generate', 'edit', 'region', 'rembg', 'upscale', 'layer']

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

export interface ProjectLayer {
  id: string
  name: string
  width: number
  height: number
  x: number
  y: number
  visible: boolean
  opacity: number
  locked: boolean
  mediaType: string
  bytes: Uint8Array
}

/** Um estado do histórico com a imagem em bytes. */
export interface ProjectImage {
  id: string
  kind: EntryKind
  label: string
  width: number
  height: number
  thumb: string
  createdAt: number
  prompt?: string
  model?: string
  cost?: number
  mediaType: string
  bytes: Uint8Array
  layers?: ProjectLayer[]
  baseVisible?: boolean
}

export interface ProjectData {
  name: string
  currentIndex: number
  entries: ProjectImage[]
  /** PNG da máscara de seleção, ou null sem seleção. */
  selection: Uint8Array | null
  savedAt: number
}

interface ManifestLayer {
  id: string
  name: string
  width: number
  height: number
  x: number
  y: number
  visible: boolean
  opacity?: number
  locked?: boolean
  mediaType: string
  file: string
}

interface ManifestEntry {
  id: string
  kind: EntryKind
  label: string
  width: number
  height: number
  thumb: string
  createdAt: number
  prompt?: string
  model?: string
  cost?: number
  mediaType: string
  file: string
  layers?: ManifestLayer[]
  baseVisible?: boolean
}

interface Manifest {
  format: string
  version: number
  app: string
  name: string
  savedAt: number
  currentIndex: number
  selection: string | null
  entries: ManifestEntry[]
}

export class ProjectFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectFileError'
  }
}

export function packProject(data: ProjectData): Uint8Array {
  const files: Zippable = {}
  const entries: ManifestEntry[] = data.entries.map((entry, position) => {
    const extension = EXTENSIONS[entry.mediaType] ?? 'bin'
    const file = `images/${String(position + 1).padStart(4, '0')}.${extension}`
    files[file] = [entry.bytes, { level: 0 }]
    const layers = entry.layers?.map((layer, layerIndex) => {
      const layerExt = EXTENSIONS[layer.mediaType] ?? 'png'
      const layerFile = `layers/${String(position + 1).padStart(4, '0')}/${String(layerIndex + 1).padStart(2, '0')}.${layerExt}`
      files[layerFile] = [layer.bytes, { level: 0 }]
      return {
        id: layer.id,
        name: layer.name,
        width: layer.width,
        height: layer.height,
        x: layer.x,
        y: layer.y,
        visible: layer.visible,
        opacity: layer.opacity,
        locked: layer.locked,
        mediaType: layer.mediaType,
        file: layerFile,
      }
    })
    return {
      id: entry.id,
      kind: entry.kind,
      label: entry.label,
      width: entry.width,
      height: entry.height,
      thumb: entry.thumb,
      createdAt: entry.createdAt,
      prompt: entry.prompt,
      model: entry.model,
      cost: entry.cost,
      mediaType: entry.mediaType,
      file,
      ...(layers && layers.length > 0 ? { layers } : {}),
      ...(entry.baseVisible === false ? { baseVisible: false } : {}),
    }
  })
  if (data.selection) files[SELECTION_FILE] = [data.selection, { level: 0 }]

  const manifest: Manifest = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    app: 'AI Studio',
    name: data.name,
    savedAt: data.savedAt,
    currentIndex: data.currentIndex,
    selection: data.selection ? SELECTION_FILE : null,
    entries,
  }
  files[MANIFEST_FILE] = strToU8(JSON.stringify(manifest, null, 2))
  return zipSync(files)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
}

function integerOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}

function unpackLayers(
  raw: unknown,
  files: Record<string, Uint8Array>,
  entryNumber: number,
): ProjectLayer[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.map((item, index) => {
    if (!isRecord(item) || typeof item.file !== 'string') {
      throw new ProjectFileError(`O projeto está corrompido: a camada ${index + 1} do estado ${entryNumber} é inválida.`)
    }
    const bytes = files[item.file]
    const width = positiveInteger(item.width)
    const height = positiveInteger(item.height)
    if (!bytes || !width || !height) {
      throw new ProjectFileError(`O projeto está corrompido: falta a imagem da camada ${index + 1} do estado ${entryNumber}.`)
    }
    const opacityRaw = typeof item.opacity === 'number' && Number.isFinite(item.opacity) ? item.opacity : 1
    return {
      id: optionalString(item.id) ?? `camada-${entryNumber}-${index + 1}`,
      name: optionalString(item.name) ?? `Camada ${index + 1}`,
      width,
      height,
      x: integerOrZero(item.x),
      y: integerOrZero(item.y),
      visible: item.visible !== false,
      opacity: Math.min(1, Math.max(0, opacityRaw)),
      locked: item.locked === true,
      mediaType: optionalString(item.mediaType) ?? 'image/png',
      bytes,
    }
  })
}

export function unpackProject(bytes: Uint8Array): ProjectData {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new ProjectFileError('Este arquivo não é um projeto do AI Studio ou está corrompido.')
  }

  const manifestBytes = files[MANIFEST_FILE]
  if (!manifestBytes) throw new ProjectFileError('Este arquivo não é um projeto do AI Studio.')
  let manifest: unknown
  try {
    manifest = JSON.parse(strFromU8(manifestBytes))
  } catch {
    throw new ProjectFileError('O projeto está corrompido: não foi possível ler o manifesto.')
  }
  if (!isRecord(manifest) || manifest.format !== PROJECT_FORMAT || !Array.isArray(manifest.entries)) {
    throw new ProjectFileError('Este arquivo não é um projeto do AI Studio.')
  }
  if (typeof manifest.version !== 'number' || manifest.version > PROJECT_VERSION) {
    throw new ProjectFileError('Este projeto foi salvo por uma versão mais nova do AI Studio.')
  }

  const entries: ProjectImage[] = manifest.entries.map((raw: unknown, position: number) => {
    const number = position + 1
    if (!isRecord(raw) || typeof raw.file !== 'string') {
      throw new ProjectFileError(`O projeto está corrompido: o estado ${number} é inválido.`)
    }
    const image = files[raw.file]
    const width = positiveInteger(raw.width)
    const height = positiveInteger(raw.height)
    if (!image || !width || !height) {
      throw new ProjectFileError(`O projeto está corrompido: falta a imagem do estado ${number}.`)
    }
    const kind = ENTRY_KINDS.find((item) => item === raw.kind) ?? 'open'
    return {
      id: optionalString(raw.id) ?? `estado-${number}`,
      kind,
      label: optionalString(raw.label) ?? `Estado ${number}`,
      width,
      height,
      thumb: optionalString(raw.thumb) ?? '',
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
      prompt: optionalString(raw.prompt),
      model: optionalString(raw.model),
      cost: typeof raw.cost === 'number' ? raw.cost : undefined,
      mediaType: optionalString(raw.mediaType) ?? 'image/png',
      bytes: image,
      layers: unpackLayers(raw.layers, files, number),
      ...(raw.baseVisible === false ? { baseVisible: false as const } : {}),
    }
  })

  const lastIndex = entries.length - 1
  const wanted = typeof manifest.currentIndex === 'number' ? Math.trunc(manifest.currentIndex) : lastIndex
  const selectionFile = typeof manifest.selection === 'string' ? manifest.selection : null

  return {
    name: optionalString(manifest.name) ?? '',
    currentIndex: Math.min(lastIndex, Math.max(entries.length > 0 ? 0 : -1, wanted)),
    entries,
    selection: (selectionFile && files[selectionFile]) || null,
    savedAt: typeof manifest.savedAt === 'number' ? manifest.savedAt : 0,
  }
}
