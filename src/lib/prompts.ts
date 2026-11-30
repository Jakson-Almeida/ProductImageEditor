import type { Bounds, Size } from '../types/editor.ts'

/*
 * Instruções enviadas aos modelos. Ficam em inglês porque é o idioma em que os
 * modelos de imagem seguem instruções com mais fidelidade; o pedido do usuário
 * vai junto, sem tradução.
 */

function percent(value: number, total: number): number {
  return Math.round(Math.min(100, Math.max(0, (value / total) * 100)))
}

/** "from 62% to 98% of the width and from 28% to 88% of the height" */
export function describeRegion(region: Bounds, doc: Size): string {
  const left = percent(region.x, doc.width)
  const right = percent(region.x + region.width, doc.width)
  const top = percent(region.y, doc.height)
  const bottom = percent(region.y + region.height, doc.height)
  return `from ${left}% to ${right}% of the width (left to right) and from ${top}% to ${bottom}% of the height (top to bottom)`
}

/**
 * Explica as imagens de referência do usuário, que começam na posição `first`
 * (1 = primeira imagem enviada). Na interface elas aparecem numeradas a partir de 1.
 */
export function describeReferences(first: number, count: number): string {
  if (count <= 0) return ''
  if (count === 1) {
    return `Image ${first} is a reference supplied by the user (the user may call it "reference 1"). Use it only as the request describes, for example to bring in an object, a person, a product, a texture or a style. Never return it instead of the result.`
  }
  const last = first + count - 1
  return `Images ${first} to ${last} are references supplied by the user (the user may call them "reference 1" to "reference ${count}", in that order). Use them only as the request describes, for example to bring in objects, people, products, textures or a style. Never return one of them instead of the result.`
}

/** Geração do zero: sem referências, o pedido vai como o usuário escreveu. */
export function buildGeneratePrompt(request: string, referenceCount = 0): string {
  if (referenceCount <= 0) return request.trim()
  return ['Create a new image as requested below.', describeReferences(1, referenceCount), '', `Request: ${request.trim()}`].join(
    '\n',
  )
}

export function buildEditPrompt(request: string, referenceCount = 0): string {
  if (referenceCount <= 0) {
    return [
      'Edit the provided image as requested below. Keep everything that the request does not mention unchanged, including the framing, composition and aspect ratio. Return the full edited image.',
      '',
      `Request: ${request.trim()}`,
    ].join('\n')
  }
  return [
    'Edit the first image as requested below. Keep everything in it that the request does not mention unchanged, including the framing, composition and aspect ratio. Return the full edited first image.',
    describeReferences(2, referenceCount),
    '',
    `Request: ${request.trim()}`,
  ].join('\n')
}

/**
 * Instrução para alterar só a região selecionada. Com `hasGuide`, a segunda imagem
 * enviada é uma cópia da original com a região destacada em magenta.
 */
export function buildRegionPrompt(
  request: string,
  region: Bounds,
  doc: Size,
  hasGuide: boolean,
  referenceCount = 0,
): string {
  const where = describeRegion(region, doc)
  const locate = hasGuide
    ? `The second image is a guide: the same picture with the area to change highlighted in translucent magenta. Use it only to locate that area, which spans roughly ${where}.`
    : `Change only one area of the image, which spans roughly ${where}.`
  const references = describeReferences(hasGuide ? 3 : 2, referenceCount)
  return [
    'Edit the first image as requested below.',
    locate,
    ...(references ? [references] : []),
    '',
    `Request (apply it ONLY inside that area): ${request.trim()}`,
    '',
    'Rules: keep everything outside that area exactly as in the first image, with the same framing, composition, colors and aspect ratio. Blend the change naturally with its surroundings. Never draw the magenta highlight, outlines or added text in the result. Return the full edited image.',
  ].join('\n')
}
