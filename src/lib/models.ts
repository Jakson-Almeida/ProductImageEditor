import type { ImageModel, ModelEndpoint, PricingLine } from '../types/openrouter.ts'

/** Lado maior aproximado, em pixels, de cada faixa de resolução da OpenRouter. */
export const RESOLUTION_PIXELS: Record<string, number> = {
  '512': 512,
  '768': 768,
  '1K': 1024,
  '1.5K': 1536,
  '2K': 2048,
  '4K': 4096,
}

/** Modelos sugeridos na primeira execução (os mais usados e os mais baratos em novembro de 2026). */
export const DEFAULT_MODEL_ID = 'google/gemini-nano-banana-2.1'

export const DEFAULT_ENABLED_MODELS = [
  'google/gemini-nano-banana-2.1',
  'openai/gpt-image-2.6-sunburst',
  'bytedance-seed/seedream-5-5',
  'bytedance-seed/seedream-5-0-flash',
  'black-forest-labs/flux-3-image',
  'google/gemini-3-pro-image',
]

export function enumValues(model: ImageModel | undefined, param: string): string[] {
  const descriptor = model?.supported_parameters?.[param]
  return descriptor?.type === 'enum' ? descriptor.values : []
}

export function referenceRange(model: ImageModel | undefined): { min: number; max: number } {
  const descriptor = model?.supported_parameters?.input_references
  if (descriptor?.type !== 'range') return { min: 0, max: 0 }
  return { min: descriptor.min, max: descriptor.max }
}

/** Gera a partir de texto (não exige imagem de origem). */
export function canGenerate(model: ImageModel | undefined): boolean {
  return referenceRange(model).min === 0
}

/** Aceita ao menos uma imagem de referência, logo consegue editar. */
export function canEdit(model: ImageModel | undefined): boolean {
  return referenceRange(model).max >= 1
}

/**
 * Menor faixa de resolução que cobre o lado maior do documento, sem passar do teto.
 * Devolve undefined quando o modelo não expõe o parâmetro.
 */
export function pickResolution(model: ImageModel | undefined, longSide: number, cap = '2K'): string | undefined {
  const tiers = enumValues(model, 'resolution')
    .filter((tier) => RESOLUTION_PIXELS[tier] !== undefined)
    .sort((a, b) => RESOLUTION_PIXELS[a] - RESOLUTION_PIXELS[b])
  if (tiers.length === 0) return undefined
  const capPixels = RESOLUTION_PIXELS[cap] ?? Infinity
  const allowed = tiers.filter((tier) => RESOLUTION_PIXELS[tier] <= capPixels)
  const pool = allowed.length > 0 ? allowed : [tiers[0]]
  // 10% de folga: um documento de 1100 px ainda cabe bem na faixa de 1K.
  return pool.find((tier) => RESOLUTION_PIXELS[tier] >= longSide * 0.9) ?? pool[pool.length - 1]
}

export function providerOf(modelId: string): string {
  return modelId.split('/')[0] ?? ''
}

/** "Google: Nano Banana 2.1" -> "Nano Banana 2.1" */
export function shortModelName(model: Pick<ImageModel, 'id' | 'name'>): string {
  const name = model.name?.trim() || model.id
  const colon = name.indexOf(': ')
  return colon > 0 ? name.slice(colon + 2) : name
}

/** Valores pequenos ganham mais casas decimais: US$ 12,50, US$ 0,018, US$ 0,0004. */
export function formatUsd(value: number): string {
  const size = Math.abs(value)
  // Replicate cobra frações de centavo; OpenRouter costuma vir em centavos/dólares.
  const maximumFractionDigits =
    size === 0 || size >= 1 ? 2 : size >= 0.01 ? 3 : size >= 0.001 ? 4 : 6
  return `US$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits })}`
}

const BILLABLE_LABELS: Record<string, string> = {
  output_image: 'imagem gerada',
  input_image: 'imagem de entrada',
  input_reference: 'imagem de referência',
  input_text: 'texto de entrada',
}

export function describePricingLine(line: PricingLine): string {
  const what = BILLABLE_LABELS[line.billable] ?? line.billable
  const variant = line.variant ? ` (${line.variant})` : ''
  if (line.unit === 'token') return `${formatUsd(line.cost_usd * 1_000_000)} por milhão de tokens de ${what}${variant}`
  if (line.unit === 'megapixel') return `${formatUsd(line.cost_usd)} por megapixel de ${what}${variant}`
  return `${formatUsd(line.cost_usd)} por ${what}${variant}`
}

/** Resumo curto do preço de saída, considerando o provedor mais barato. */
export function summarizePricing(endpoints: readonly ModelEndpoint[]): string {
  const outputs = endpoints.flatMap((endpoint) =>
    (endpoint.pricing ?? []).filter((line) => line.billable === 'output_image'),
  )
  if (outputs.length === 0) return 'Preço não informado'
  for (const unit of ['image', 'megapixel', 'token']) {
    const lines = outputs.filter((line) => line.unit === unit)
    if (lines.length === 0) continue
    const cheapest = Math.min(...lines.map((line) => line.cost_usd))
    const several = new Set(lines.map((line) => line.cost_usd)).size > 1
    const prefix = several ? 'a partir de ' : ''
    if (unit === 'image') return `${prefix}${formatUsd(cheapest)} por imagem`
    if (unit === 'megapixel') return `${prefix}${formatUsd(cheapest)} por megapixel`
    return `${prefix}${formatUsd(cheapest * 1_000_000)} por milhão de tokens de saída`
  }
  return 'Preço não informado'
}
