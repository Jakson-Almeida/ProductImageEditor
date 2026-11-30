import { strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  packProject,
  PROJECT_FORMAT,
  PROJECT_VERSION,
  ProjectFileError,
  unpackProject,
  type ProjectData,
  type ProjectImage,
} from './projectFile.ts'

function image(id: string, extra: Partial<ProjectImage> = {}): ProjectImage {
  return {
    id,
    kind: 'open',
    label: `Abrir ${id}.png`,
    width: 640,
    height: 480,
    thumb: 'data:image/jpeg;base64,AAAA',
    createdAt: 1_700_000_000_000,
    mediaType: 'image/png',
    bytes: new Uint8Array([137, 80, 78, 71, id.length]),
    ...extra,
  }
}

function project(extra: Partial<ProjectData> = {}): ProjectData {
  return {
    name: 'Catálogo de verão',
    currentIndex: 1,
    entries: [
      image('a'),
      image('b', {
        kind: 'region',
        label: 'Editar região: neve nas árvores',
        prompt: 'Adicionar neve nas árvores selecionadas',
        model: 'google/gemini-nano-banana-2.1',
        cost: 0.039,
        mediaType: 'image/jpeg',
        bytes: new Uint8Array([255, 216, 255, 1, 2, 3]),
      }),
    ],
    selection: new Uint8Array([9, 8, 7]),
    savedAt: 1_700_000_500_000,
    ...extra,
  }
}

function withManifest(change: (manifest: Record<string, unknown>) => void): Uint8Array {
  const files = unzipSync(packProject(project()))
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json'])) as Record<string, unknown>
  change(manifest)
  return zipSync({ ...files, 'manifest.json': strToU8(JSON.stringify(manifest)) })
}

describe('arquivo de projeto (.aistudio)', () => {
  it('ida e volta preserva nome, histórico, estado atual e seleção', () => {
    const original = project()
    expect(unpackProject(packProject(original))).toEqual(original)
  })

  it('guarda as imagens nos bytes originais, com a extensão do formato', () => {
    const files = unzipSync(packProject(project()))
    expect(Object.keys(files).sort()).toEqual([
      'images/0001.png',
      'images/0002.jpg',
      'manifest.json',
      'selection.png',
    ])
    expect([...files['images/0002.jpg']]).toEqual([255, 216, 255, 1, 2, 3])
  })

  it('preserva camadas sobrepostas', () => {
    const original = project({
      entries: [
        image('a', {
          layers: [
            {
              id: 'layer-1',
              name: 'Sem fundo',
              width: 100,
              height: 80,
              x: 12,
              y: 34,
              visible: true,
              opacity: 0.85,
              locked: true,
              mediaType: 'image/png',
              bytes: new Uint8Array([1, 2, 3, 4]),
            },
          ],
        }),
      ],
      currentIndex: 0,
      selection: null,
    })
    const roundtrip = unpackProject(packProject(original))
    expect(roundtrip.entries[0].layers).toEqual(original.entries[0].layers)
    const files = unzipSync(packProject(original))
    expect(files['layers/0001/01.png']).toBeTruthy()
  })

  it('o manifesto identifica o formato e a versão', () => {
    const files = unzipSync(packProject(project()))
    const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
    expect(manifest).toMatchObject({
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      name: 'Catálogo de verão',
      currentIndex: 1,
      selection: 'selection.png',
    })
    expect(manifest.entries[1]).toMatchObject({ file: 'images/0002.jpg', model: 'google/gemini-nano-banana-2.1' })
    expect(manifest.entries[0]).not.toHaveProperty('bytes')
  })

  it('projeto sem seleção não inclui a máscara', () => {
    const packed = packProject(project({ selection: null }))
    expect(Object.keys(unzipSync(packed))).not.toContain('selection.png')
    expect(unpackProject(packed).selection).toBeNull()
  })

  it('projeto vazio abre com índice -1', () => {
    const data = unpackProject(packProject(project({ entries: [], currentIndex: -1, selection: null })))
    expect(data.entries).toEqual([])
    expect(data.currentIndex).toBe(-1)
  })

  it('corrige um estado atual fora do intervalo', () => {
    expect(unpackProject(withManifest((m) => (m.currentIndex = 99))).currentIndex).toBe(1)
    expect(unpackProject(withManifest((m) => (m.currentIndex = -5))).currentIndex).toBe(0)
    expect(unpackProject(withManifest((m) => delete m.currentIndex)).currentIndex).toBe(1)
  })

  it('recusa arquivos que não são zip', () => {
    expect(() => unpackProject(new Uint8Array([1, 2, 3, 4]))).toThrow(ProjectFileError)
    expect(() => unpackProject(strToU8('isto não é um projeto'))).toThrow(/não é um projeto do AI Studio/)
  })

  it('recusa um zip sem manifesto ou de outro formato', () => {
    expect(() => unpackProject(zipSync({ 'foto.png': new Uint8Array([1]) }))).toThrow(/não é um projeto/)
    expect(() => unpackProject(withManifest((m) => (m.format = 'outro')))).toThrow(/não é um projeto/)
    expect(() => unpackProject(zipSync({ 'manifest.json': strToU8('{ quebrado') }))).toThrow(/corrompido/)
  })

  it('recusa projetos de uma versão mais nova', () => {
    expect(() => unpackProject(withManifest((m) => (m.version = PROJECT_VERSION + 1)))).toThrow(/versão mais nova/)
  })

  it('avisa quando falta a imagem de um estado', () => {
    const files = unzipSync(packProject(project()))
    delete files['images/0002.jpg']
    expect(() => unpackProject(zipSync(files))).toThrow(/falta a imagem do estado 2/)
  })

  it('recusa dimensões inválidas', () => {
    const broken = withManifest((m) => {
      ;(m.entries as Array<Record<string, unknown>>)[0].width = 0
    })
    expect(() => unpackProject(broken)).toThrow(ProjectFileError)
  })
})
