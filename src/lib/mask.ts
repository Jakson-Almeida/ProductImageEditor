import type { Bounds } from '../types/editor.ts'

/*
 * Funções puras sobre máscaras de seleção. Uma máscara é um mapa de intensidades
 * (0 = fora, 255 = dentro) lido de um vetor com `stride` bytes por pixel, a partir de `offset`.
 * Para o canal alfa de um ImageData use stride 4 e offset 3.
 */

export interface MaskLayout {
  stride?: number
  offset?: number
  threshold?: number
}

/** Copia o canal alfa de um vetor RGBA. */
export function extractAlpha(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(rgba.length >> 2)
  for (let i = 0, j = 3; i < alpha.length; i++, j += 4) alpha[i] = rgba[j]
  return alpha
}

/** Menor retângulo que contém todos os pixels selecionados, ou null se a máscara está vazia. */
export function maskBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  { stride = 1, offset = 0, threshold = 8 }: MaskLayout = {},
): Bounds | null {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      if (data[(row + x) * stride + offset] < threshold) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      maxY = y
    }
  }
  if (maxX < 0) return null
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}

/**
 * Índices dos pixels selecionados que encostam em um pixel não selecionado.
 * É o contorno desenhado como "formigas marchando". A borda do vetor não conta como contorno.
 */
export function findEdgePixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  { stride = 1, offset = 0, threshold = 128 }: MaskLayout = {},
): Uint32Array {
  const edges: number[] = []
  const inside = (index: number) => data[index * stride + offset] >= threshold
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (!inside(index)) continue
      if (
        (x > 0 && !inside(index - 1)) ||
        (x < width - 1 && !inside(index + 1)) ||
        (y > 0 && !inside(index - width)) ||
        (y < height - 1 && !inside(index + width))
      ) {
        edges.push(index)
      }
    }
  }
  return Uint32Array.from(edges)
}

function blurLines(
  source: Uint8ClampedArray,
  target: Uint8ClampedArray,
  length: number,
  lines: number,
  radius: number,
  step: number,
  lineStride: number,
) {
  const window = radius * 2 + 1
  const last = length - 1
  for (let line = 0; line < lines; line++) {
    const base = line * lineStride
    let sum = 0
    for (let k = -radius; k <= radius; k++) {
      sum += source[base + Math.min(last, Math.max(0, k)) * step]
    }
    for (let i = 0; i < length; i++) {
      target[base + i * step] = sum / window
      const entering = Math.min(last, i + radius + 1)
      const leaving = Math.max(0, i - radius)
      sum += source[base + entering * step] - source[base + leaving * step]
    }
  }
}

/**
 * Transição suave apenas do lado de dentro da seleção: vale 0 na borda e cresce até 255
 * ao longo de `featherWidth` pixels para dentro. Fora da seleção o resultado é sempre 0,
 * então a edição por região nunca altera pixels não selecionados.
 *
 * Em seleções finas a largura é reduzida até que o miolo volte a ficar totalmente opaco.
 */
export function featherInside(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  featherWidth: number,
): Uint8ClampedArray {
  let radius = Math.round(featherWidth / 2)
  while (radius >= 1) {
    const blurred = featherMask(alpha, width, height, radius)
    let peak = 0
    for (let i = 0; i < blurred.length; i++) if (blurred[i] > peak) peak = blurred[i]
    if (peak >= 250 || radius === 1) {
      // O desfoque vale ~127 na borda: remapeia 127..255 para 0..255.
      for (let i = 0; i < blurred.length; i++) {
        blurred[i] = Math.min(alpha[i], (blurred[i] - 127.5) * 2)
      }
      return blurred
    }
    radius = Math.floor(radius / 2)
  }
  return new Uint8ClampedArray(alpha)
}

/**
 * Suaviza a borda da máscara com um desfoque de caixa repetido (aproxima um gaussiano).
 * Fora da imagem vale o pixel da borda, então seleções encostadas na margem não clareiam.
 */
export function featherMask(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  passes = 2,
): Uint8ClampedArray {
  const r = Math.floor(radius)
  const current = new Uint8ClampedArray(alpha)
  if (r <= 0 || width <= 0 || height <= 0) return current
  const scratch = new Uint8ClampedArray(alpha.length)
  for (let pass = 0; pass < passes; pass++) {
    blurLines(current, scratch, width, height, r, 1, width)
    blurLines(scratch, current, height, width, r, width, 1)
  }
  return current
}
