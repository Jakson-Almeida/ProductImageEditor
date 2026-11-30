import { describe, expect, it } from 'vitest'
import {
  clampSide,
  effectiveBackground,
  EXPORT_FORMATS,
  exportFileName,
  MAX_EXPORT_SIDE,
  scalePercent,
  sizeFromScale,
  sizeFromSide,
} from './exportImage.ts'
import { baseName, formatBytes, safeFileName } from './files.ts'

const doc = { width: 1920, height: 1080 }

describe('dimensões de exportação', () => {
  it('calcula o tamanho a partir da escala', () => {
    expect(sizeFromScale(doc, 100)).toEqual(doc)
    expect(sizeFromScale(doc, 50)).toEqual({ width: 960, height: 540 })
    expect(sizeFromScale(doc, 200)).toEqual({ width: 3840, height: 2160 })
  })

  it('com a proporção travada, um lado define o outro', () => {
    expect(sizeFromSide(doc, 'width', 800)).toEqual({ width: 800, height: 450 })
    expect(sizeFromSide(doc, 'height', 540)).toEqual({ width: 960, height: 540 })
    expect(sizeFromSide({ width: 1000, height: 333 }, 'width', 100)).toEqual({ width: 100, height: 33 })
  })

  it('mantém os lados entre 1 px e o limite do canvas', () => {
    expect(clampSide(0)).toBe(1)
    expect(clampSide(-20)).toBe(1)
    expect(clampSide(Number.NaN)).toBe(1)
    expect(clampSide(99999)).toBe(MAX_EXPORT_SIDE)
    expect(clampSide(10.6)).toBe(11)
    expect(sizeFromScale(doc, 5000).width).toBe(MAX_EXPORT_SIDE)
    expect(sizeFromSide(doc, 'width', 1).height).toBe(1)
  })

  it('informa a escala em porcentagem', () => {
    expect(scalePercent(doc, { width: 960, height: 540 })).toBe(50)
    expect(scalePercent(doc, { width: 800, height: 450 })).toBe(41.7)
  })
})

describe('formatos de exportação', () => {
  it('JPEG não tem transparência e sempre recebe um fundo', () => {
    expect(EXPORT_FORMATS.jpeg.alpha).toBe(false)
    expect(effectiveBackground({ format: 'jpeg', background: null })).toBe('#ffffff')
    expect(effectiveBackground({ format: 'jpeg', background: '#000000' })).toBe('#000000')
  })

  it('PNG e WebP mantêm a transparência, a menos que se escolha uma cor', () => {
    expect(effectiveBackground({ format: 'png', background: null })).toBeNull()
    expect(effectiveBackground({ format: 'webp', background: null })).toBeNull()
    expect(effectiveBackground({ format: 'png', background: '#112233' })).toBe('#112233')
  })

  it('só os formatos com perdas têm controle de qualidade', () => {
    expect([EXPORT_FORMATS.png.lossy, EXPORT_FORMATS.jpeg.lossy, EXPORT_FORMATS.webp.lossy]).toEqual([
      false,
      true,
      true,
    ])
  })

  it('monta o nome do arquivo com a extensão do formato', () => {
    expect(exportFileName('produto', 'png')).toBe('produto.png')
    expect(exportFileName('produto', 'jpeg')).toBe('produto.jpg')
    expect(exportFileName('produto', 'webp')).toBe('produto.webp')
  })
})

describe('nomes de arquivo', () => {
  it('extrai o nome sem pasta e sem extensão', () => {
    expect(baseName('foto.png')).toBe('foto')
    expect(baseName('C:\\Imagens\\foto.final.jpg')).toBe('foto.final')
    expect(baseName('pasta/sem-extensao')).toBe('sem-extensao')
    expect(baseName('.oculto')).toBe('.oculto')
  })

  it('remove caracteres proibidos em nomes de arquivo', () => {
    expect(safeFileName('Catálogo: verão/2026?')).toBe('Catálogo verão2026')
    expect(safeFileName('  nome   com   espaços  ')).toBe('nome com espaços')
    expect(safeFileName('relatório.')).toBe('relatório')
    expect(safeFileName('???')).toBe('imagem')
    expect(safeFileName('', 'projeto')).toBe('projeto')
  })

  it('formata tamanhos de arquivo', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatBytes(52 * 1024)).toBe('52 KB')
    expect(formatBytes(1.25 * 1024 * 1024)).toBe('1,25 MB')
    expect(formatBytes(25 * 1024 * 1024)).toBe('25,0 MB')
  })
})
