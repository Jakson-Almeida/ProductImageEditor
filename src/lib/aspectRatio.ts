/** Converte "16:9" (ou "9:19.5") em largura/altura. Devolve null para "auto" e valores inválidos. */
export function parseAspectRatio(value: string): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(value)
  if (!match) return null
  const width = Number(match[1])
  const height = Number(match[2])
  if (!(width > 0) || !(height > 0)) return null
  return width / height
}

/**
 * Escolhe, entre as proporções aceitas pelo modelo, a mais próxima da imagem.
 * A distância é medida em escala logarítmica, para que 2:1 e 1:2 fiquem igualmente longe de 1:1.
 */
export function closestAspectRatio(width: number, height: number, options: readonly string[]): string | null {
  if (!(width > 0) || !(height > 0)) return null
  const target = Math.log(width / height)
  let best: string | null = null
  let bestDistance = Infinity
  for (const option of options) {
    const ratio = parseAspectRatio(option)
    if (ratio === null) continue
    const distance = Math.abs(Math.log(ratio) - target)
    if (distance < bestDistance) {
      best = option
      bestDistance = distance
    }
  }
  return best
}

/** Ordena proporções da mais alta (retrato) para a mais larga (paisagem); "auto" vem primeiro. */
export function sortAspectRatios(options: readonly string[]): string[] {
  return [...options].sort((a, b) => (parseAspectRatio(a) ?? 0) - (parseAspectRatio(b) ?? 0))
}
