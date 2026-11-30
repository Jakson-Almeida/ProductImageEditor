/**
 * Mistura `edited` sobre `base` (ambos RGBA, mesmo tamanho) usando a máscara como peso:
 * onde a máscara vale 0 o pixel original é mantido byte a byte; onde vale 255 entra o editado.
 */
export function blendWithMask(
  base: Uint8ClampedArray,
  edited: Uint8ClampedArray,
  mask: Uint8ClampedArray,
): Uint8ClampedArray<ArrayBuffer> {
  if (base.length !== edited.length || base.length !== mask.length * 4) {
    throw new Error('A imagem editada e a máscara precisam ter o tamanho do documento.')
  }
  const out = new Uint8ClampedArray(base.length)
  for (let pixel = 0, offset = 0; pixel < mask.length; pixel++, offset += 4) {
    const weight = mask[pixel]
    if (weight === 0) {
      out[offset] = base[offset]
      out[offset + 1] = base[offset + 1]
      out[offset + 2] = base[offset + 2]
      out[offset + 3] = base[offset + 3]
    } else if (weight === 255) {
      out[offset] = edited[offset]
      out[offset + 1] = edited[offset + 1]
      out[offset + 2] = edited[offset + 2]
      out[offset + 3] = edited[offset + 3]
    } else {
      const t = weight / 255
      out[offset] = base[offset] + (edited[offset] - base[offset]) * t
      out[offset + 1] = base[offset + 1] + (edited[offset + 1] - base[offset + 1]) * t
      out[offset + 2] = base[offset + 2] + (edited[offset + 2] - base[offset + 2]) * t
      out[offset + 3] = base[offset + 3] + (edited[offset + 3] - base[offset + 3]) * t
    }
  }
  return out
}
