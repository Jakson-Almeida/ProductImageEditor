import { create } from 'zustand'
import { decodeImage, drawScaled, encodeReference, fitWithin, makeThumbnail } from '../lib/image.ts'
import { USER_REFERENCE_SIDE } from '../lib/references.ts'

/** Imagem trazida pelo usuário para guiar a IA. Não entra no projeto nem no histórico. */
export interface ReferenceImage {
  id: string
  name: string
  /** Tamanho original, em pixels. */
  width: number
  height: number
  /** Já reduzida e codificada, pronta para enviar ao modelo. */
  dataUrl: string
  thumb: string
}

export interface ReferenceSource {
  blob: Blob
  name: string
}

export interface AddReferencesResult {
  added: number
  /** Não couberam no limite do modelo. */
  skipped: number
  /** Não eram imagens ou não puderam ser lidas. */
  failed: string[]
}

interface ReferencesState {
  items: ReferenceImage[]
  /** Imagens sendo preparadas agora; já contam para o limite. */
  pending: number
}

export const useReferences = create<ReferencesState>(() => ({ items: [], pending: 0 }))

const get = useReferences.getState
const set = useReferences.setState

async function prepare(source: ReferenceSource): Promise<ReferenceImage> {
  const bitmap = await decodeImage(source.blob)
  try {
    const size = fitWithin(bitmap, USER_REFERENCE_SIDE)
    return {
      id: crypto.randomUUID(),
      name: source.name,
      width: bitmap.width,
      height: bitmap.height,
      dataUrl: encodeReference(drawScaled(bitmap, size.width, size.height)),
      thumb: makeThumbnail(bitmap, bitmap, 96),
    }
  } finally {
    bitmap.close()
  }
}

/** Adiciona as imagens na ordem recebida, até completar `available` referências. */
export async function addReferences(sources: ReferenceSource[], available: number): Promise<AddReferencesResult> {
  const failed: string[] = []
  const candidates = sources.filter((source) => {
    const isImage = !source.blob.type || source.blob.type.startsWith('image/')
    if (!isImage) failed.push(source.name)
    return isImage
  })
  const room = Math.max(0, available - get().items.length - get().pending)
  const accepted = candidates.slice(0, room)
  const skipped = candidates.length - accepted.length
  if (accepted.length === 0) return { added: 0, skipped, failed }

  set({ pending: get().pending + accepted.length })
  const results = await Promise.allSettled(accepted.map(prepare))
  const ready: ReferenceImage[] = []
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') ready.push(result.value)
    else failed.push(accepted[index].name)
  })
  set({ items: [...get().items, ...ready], pending: get().pending - accepted.length })
  return { added: ready.length, skipped, failed }
}

export function removeReference(id: string) {
  set({ items: get().items.filter((item) => item.id !== id) })
}

export function clearReferences() {
  set({ items: [] })
}
