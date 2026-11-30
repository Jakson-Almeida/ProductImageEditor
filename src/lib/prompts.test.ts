import { describe, expect, it } from 'vitest'
import { buildEditPrompt, buildRegionPrompt, describeRegion } from './prompts.ts'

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
