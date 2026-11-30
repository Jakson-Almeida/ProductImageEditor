import type { ImageModel } from '../types/openrouter.ts'
import { referenceRange } from './models.ts'

/** generate: sem imagem aberta; edit: imagem inteira; region: só a seleção. */
export type AiMode = 'generate' | 'edit' | 'region'

/** Tipo do arrasto de um item do histórico até o prompt (o dado é o id da entrada). */
export const HISTORY_DRAG_TYPE = 'application/x-ai-studio-entry'

/** Limite usado enquanto a lista de modelos não carregou. */
export const UNKNOWN_MODEL_REFERENCES = 4

/** Lado maior, em pixels, das imagens de referência trazidas pelo usuário. */
export const USER_REFERENCE_SIDE = 1536

export interface ReferenceSlots {
  /** Total de imagens que o modelo aceita por requisição. */
  max: number
  /** Ocupadas pelo próprio editor: a imagem aberta e, na edição de região, a imagem-guia. */
  reserved: number
  /** A imagem-guia com a região destacada vai junto. */
  guide: boolean
  /** Sobram para as referências do usuário. */
  available: number
}

/**
 * Quantas imagens de referência do usuário cabem na requisição. A imagem aberta vem
 * sempre primeiro e a guia tem prioridade sobre as referências, porque sem ela o
 * modelo localiza a região só pela descrição em texto.
 */
export function referenceSlots(model: ImageModel | undefined, mode: AiMode): ReferenceSlots {
  const max = model ? referenceRange(model).max : UNKNOWN_MODEL_REFERENCES
  const guide = mode === 'region' && max >= 2
  const reserved = mode === 'generate' ? 0 : 1 + (guide ? 1 : 0)
  return { max, reserved, guide, available: Math.max(0, max - reserved) }
}

function images(count: number): string {
  return count === 1 ? '1 imagem' : `${count} imagens`
}

/** "Nano Banana 2.1 aceita 14 imagens por pedido: a imagem aberta e até 13 de referência." */
export function describeReferenceLimit(modelName: string, slots: ReferenceSlots, mode: AiMode): string {
  if (slots.max === 0) return `${modelName} não aceita imagens de referência.`
  if (mode === 'generate') return `${modelName} aceita até ${images(slots.available)} de referência.`
  if (slots.available === 0) {
    return slots.guide
      ? `${modelName} aceita ${images(slots.max)} por pedido, já ocupadas pela imagem aberta e pela guia da seleção.`
      : `${modelName} aceita só a imagem aberta; não sobra espaço para referências.`
  }
  const own = slots.guide ? 'a imagem aberta, a guia da seleção' : 'a imagem aberta'
  return `${modelName} aceita ${images(slots.max)} por pedido: ${own} e até ${slots.available} de referência.`
}
