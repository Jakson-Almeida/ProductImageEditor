import type { ImageModel } from '../types/openrouter.ts'
import { parseAspectRatio, sortAspectRatios } from './aspectRatio.ts'
import { canEdit, canGenerate, enumValues, RESOLUTION_PIXELS, shortModelName } from './models.ts'

export type ModelPurpose = 'generate' | 'edit'

export interface Choice {
  value: string
  label: string
}

const QUALITY_LABELS: Record<string, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  xhigh: 'Muito alta',
  max: 'Máxima',
}

/** Modelos habilitados que servem para a tarefa. O modelo em uso aparece sempre, mesmo desabilitado. */
export function modelChoices(
  models: readonly ImageModel[],
  enabled: readonly string[],
  purpose: ModelPurpose,
  current: string,
): Choice[] {
  const byId = new Map(models.map((model) => [model.id, model]))
  const ids = enabled.includes(current) ? [...enabled] : [current, ...enabled]
  return ids
    .filter((id) => {
      if (id === current) return true
      const model = byId.get(id)
      // Sem a lista carregada não dá para filtrar por capacidade: mostra todos os habilitados.
      if (models.length === 0) return true
      if (!model) return false
      return purpose === 'generate' ? canGenerate(model) : canEdit(model)
    })
    .map((id) => {
      const model = byId.get(id)
      return { value: id, label: model ? shortModelName(model) : id }
    })
}

export function aspectChoices(model: ImageModel | undefined): Choice[] {
  const values = enumValues(model, 'aspect_ratio')
  const ratios = sortAspectRatios(values.filter((value) => parseAspectRatio(value) !== null))
  const choices = ratios.map((value) => ({ value, label: value }))
  return values.includes('auto') ? [{ value: 'auto', label: 'Automática' }, ...choices] : choices
}

/** Proporção a usar com este modelo: a desejada, se ele aceitar, ou a mais próxima de um quadrado. */
export function effectiveAspect(model: ImageModel | undefined, wanted: string): string | undefined {
  const choices = aspectChoices(model)
  if (choices.length === 0) return undefined
  if (choices.some((choice) => choice.value === wanted)) return wanted
  return choices.find((choice) => choice.value === '1:1')?.value ?? choices[0].value
}

export function resolutionChoices(model: ImageModel | undefined): Choice[] {
  const tiers = enumValues(model, 'resolution')
    .filter((tier) => RESOLUTION_PIXELS[tier] !== undefined)
    .sort((a, b) => RESOLUTION_PIXELS[a] - RESOLUTION_PIXELS[b])
  if (tiers.length === 0) return []
  return [
    { value: 'auto', label: 'Automática' },
    ...tiers.map((tier) => ({ value: tier, label: `${tier} (~${RESOLUTION_PIXELS[tier]} px)` })),
  ]
}

export function qualityChoices(model: ImageModel | undefined): Choice[] {
  const values = enumValues(model, 'quality').filter((value) => value !== 'auto')
  if (values.length === 0) return []
  return [
    { value: 'auto', label: 'Automática' },
    ...values.map((value) => ({ value, label: QUALITY_LABELS[value] ?? value })),
  ]
}
