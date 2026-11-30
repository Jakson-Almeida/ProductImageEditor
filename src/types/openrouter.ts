export type ParamDescriptor =
  | { type: 'enum'; values: string[] }
  | { type: 'range'; min: number; max: number }
  | { type: 'boolean' }

export interface ImageModel {
  id: string
  name: string
  description?: string
  created?: number
  architecture?: {
    input_modalities?: string[]
    output_modalities?: string[]
  }
  supported_parameters?: Record<string, ParamDescriptor | undefined>
  supports_streaming?: boolean
}

export interface PricingLine {
  billable: string
  unit: string
  cost_usd: number
  variant?: string
}

export interface ModelEndpoint {
  provider_name: string
  provider_slug: string
  supported_parameters?: Record<string, ParamDescriptor | undefined>
  pricing?: PricingLine[]
}

export interface ImageUsage {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
  /** Custo em USD (OpenRouter informa; na Replicate é estimado a partir do predict_time). */
  cost?: number
  /** Segundos de execução na Replicate (`metrics.predict_time`). */
  predict_time?: number
  /** SKU de hardware usado na estimativa (ex.: gpu-t4). */
  hardware?: string
  /** true quando o custo foi estimado localmente (Replicate não devolve USD). */
  cost_estimated?: boolean
  provider?: 'openrouter' | 'replicate'
}

export interface ImageReference {
  type: 'image_url'
  image_url: { url: string }
}

/** Corpo enviado a `POST /api/images`. */
export interface ImageRequestBody {
  model: string
  prompt: string
  input_references?: ImageReference[]
  aspect_ratio?: string
  resolution?: string
  quality?: string
  output_format?: string
}

export interface KeyInfo {
  label?: string
  usage?: number
  usage_daily?: number
  usage_weekly?: number
  usage_monthly?: number
  limit?: number | null
  limit_remaining?: number | null
  limit_reset?: string | null
  is_free_tier?: boolean
}

export interface HealthInfo {
  ok: boolean
  keyConfigured: boolean
  replicateConfigured?: boolean
}
