import { describe, expect, it } from 'vitest'
import { nanoBanana, singleReference, textOnly } from '../test/fixtures.ts'
import type { ImageModel } from '../types/openrouter.ts'
import { describeReferenceLimit, referenceSlots, UNKNOWN_MODEL_REFERENCES } from './references.ts'

const twoImages: ImageModel = {
  ...singleReference,
  supported_parameters: { input_references: { type: 'range', min: 0, max: 2 } },
}

describe('vagas para imagens de referência', () => {
  it('na geração do zero, todas as imagens aceitas pelo modelo são do usuário', () => {
    expect(referenceSlots(nanoBanana, 'generate')).toEqual({ max: 14, reserved: 0, guide: false, available: 14 })
  })

  it('na edição, a imagem aberta ocupa uma vaga', () => {
    expect(referenceSlots(nanoBanana, 'edit')).toMatchObject({ reserved: 1, available: 13 })
  })

  it('na edição de região, a guia ocupa mais uma vaga', () => {
    expect(referenceSlots(nanoBanana, 'region')).toMatchObject({ reserved: 2, guide: true, available: 12 })
  })

  it('a guia tem prioridade quando o modelo aceita só duas imagens', () => {
    expect(referenceSlots(twoImages, 'region')).toMatchObject({ guide: true, available: 0 })
    expect(referenceSlots(twoImages, 'edit')).toMatchObject({ guide: false, available: 1 })
  })

  it('modelo de uma imagem: sem guia e sem vaga na edição, uma vaga na geração', () => {
    expect(referenceSlots(singleReference, 'region')).toMatchObject({ guide: false, reserved: 1, available: 0 })
    expect(referenceSlots(singleReference, 'generate').available).toBe(1)
  })

  it('modelo só de texto não tem vagas', () => {
    expect(referenceSlots(textOnly, 'generate').available).toBe(0)
    expect(referenceSlots(textOnly, 'edit').available).toBe(0)
  })

  it('sem a lista de modelos, usa um limite conservador', () => {
    expect(referenceSlots(undefined, 'generate').available).toBe(UNKNOWN_MODEL_REFERENCES)
    expect(referenceSlots(undefined, 'region').available).toBe(UNKNOWN_MODEL_REFERENCES - 2)
  })
})

describe('mensagem do limite', () => {
  it('explica o que ocupa as vagas em cada modo', () => {
    expect(describeReferenceLimit('Nano Banana', referenceSlots(nanoBanana, 'generate'), 'generate')).toBe(
      'Nano Banana aceita até 14 imagens de referência.',
    )
    expect(describeReferenceLimit('Nano Banana', referenceSlots(nanoBanana, 'edit'), 'edit')).toBe(
      'Nano Banana aceita 14 imagens por pedido: a imagem aberta e até 13 de referência.',
    )
    expect(describeReferenceLimit('Nano Banana', referenceSlots(nanoBanana, 'region'), 'region')).toBe(
      'Nano Banana aceita 14 imagens por pedido: a imagem aberta, a guia da seleção e até 12 de referência.',
    )
  })

  it('avisa quando não sobra vaga', () => {
    expect(describeReferenceLimit('X', referenceSlots(twoImages, 'region'), 'region')).toBe(
      'X aceita 2 imagens por pedido, já ocupadas pela imagem aberta e pela guia da seleção.',
    )
    expect(describeReferenceLimit('X', referenceSlots(singleReference, 'edit'), 'edit')).toBe(
      'X aceita só a imagem aberta; não sobra espaço para referências.',
    )
    expect(describeReferenceLimit('X', referenceSlots(textOnly, 'generate'), 'generate')).toBe(
      'X não aceita imagens de referência.',
    )
  })

  it('usa o singular para uma imagem', () => {
    expect(describeReferenceLimit('X', referenceSlots(singleReference, 'generate'), 'generate')).toBe(
      'X aceita até 1 imagem de referência.',
    )
  })
})
