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

export function buildEditPrompt(request: string): string {
  return [
    'Edit the provided image as requested below. Keep everything that the request does not mention unchanged, including the framing, composition and aspect ratio. Return the full edited image.',
    '',
    `Request: ${request.trim()}`,
  ].join('\n')
}

/**
 * Instrução para alterar só a região selecionada. Com `hasGuide`, a segunda imagem
 * enviada é uma cópia da original com a região destacada em magenta.
 */
export function buildRegionPrompt(request: string, region: Bounds, doc: Size, hasGuide: boolean): string {
  const where = describeRegion(region, doc)
  const locate = hasGuide
    ? `The second image is a guide: the same picture with the area to change highlighted in translucent magenta. Use it only to locate that area, which spans roughly ${where}.`
    : `Change only one area of the image, which spans roughly ${where}.`
  return [
    'Edit the first image as requested below.',
    locate,
    '',
    `Request (apply it ONLY inside that area): ${request.trim()}`,
    '',
    'Rules: keep everything outside that area exactly as in the first image, with the same framing, composition, colors and aspect ratio. Blend the change naturally with its surroundings. Never draw the magenta highlight, outlines or added text in the result. Return the full edited image.',
  ].join('\n')
}
