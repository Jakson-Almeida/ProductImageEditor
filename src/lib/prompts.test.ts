import { describe, expect, it } from 'vitest'
import {
  buildEditPrompt,
  buildGeneratePrompt,
  buildRegionPrompt,
  describeReferences,
  describeRegion,
} from './prompts.ts'

const doc = { width: 2000, height: 1000 }
const region = { x: 1240, y: 280, width: 720, height: 600 }

describe('instruções enviadas aos modelos', () => {
  it('descreve a região em porcentagens do documento', () => {
    expect(describeRegion(region, doc)).toBe(
      'from 62% to 98% of the width (left to right) and from 28% to 88% of the height (top to bottom)',
    )
  })

  it('limita as porcentagens a 0-100', () => {
    expect(describeRegion({ x: -50, y: 0, width: 5000, height: 1000 }, doc)).toContain('from 0% to 100% of the width')
  })

  it('a edição da imagem inteira leva o pedido do usuário sem alterações', () => {
    const prompt = buildEditPrompt('  Deixar o céu nublado  ')
    expect(prompt).toContain('Request: Deixar o céu nublado')
    expect(prompt).toContain('aspect ratio')
  })

  it('com imagem-guia, explica o destaque em magenta e proíbe desenhá-lo', () => {
    const prompt = buildRegionPrompt('Adicionar neve nas árvores', region, doc, true)
    expect(prompt).toContain('The second image is a guide')
    expect(prompt).toContain('from 62% to 98% of the width')
    expect(prompt).toContain('Request (apply it ONLY inside that area): Adicionar neve nas árvores')
    expect(prompt).toContain('Never draw the magenta highlight')
  })

  it('sem imagem-guia, não menciona uma segunda imagem', () => {
    const prompt = buildRegionPrompt('Adicionar neve', region, doc, false)
    expect(prompt).not.toContain('second image')
    expect(prompt).toContain('from 28% to 88% of the height')
  })
})

describe('instruções com imagens de referência do usuário', () => {
  it('sem referências, a geração envia o pedido como foi escrito', () => {
    expect(buildGeneratePrompt('  Um gato astronauta  ')).toBe('Um gato astronauta')
  })

  it('na geração, as referências começam na primeira imagem', () => {
    const prompt = buildGeneratePrompt('Colocar o produto da referência 1 numa mesa', 2)
    expect(prompt).toContain('Images 1 to 2 are references supplied by the user')
    expect(prompt).toContain('"reference 1" to "reference 2"')
    expect(prompt).toContain('Request: Colocar o produto da referência 1 numa mesa')
  })

  it('na edição, as referências vêm depois da imagem aberta', () => {
    const prompt = buildEditPrompt('Trocar o tênis pelo da referência 1', 1)
    expect(prompt).toContain('Edit the first image')
    expect(prompt).toContain('Image 2 is a reference supplied by the user')
    expect(buildEditPrompt('x')).not.toContain('reference')
  })

  it('na edição de região, as referências vêm depois da guia', () => {
    expect(buildRegionPrompt('x', region, doc, true, 3)).toContain('Images 3 to 5 are references')
    expect(buildRegionPrompt('x', region, doc, false, 1)).toContain('Image 2 is a reference')
    expect(buildRegionPrompt('x', region, doc, true)).not.toContain('supplied by the user')
  })

  it('descreve uma ou várias referências', () => {
    expect(describeReferences(4, 0)).toBe('')
    expect(describeReferences(2, 1)).toMatch(/^Image 2 is a reference/)
    expect(describeReferences(2, 3)).toMatch(/^Images 2 to 4 are references/)
  })
})
