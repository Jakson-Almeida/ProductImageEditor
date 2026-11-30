import type { ImageModel } from '../types/openrouter.ts'

/* Modelos de exemplo, no formato devolvido por GET /api/v1/images/models. */

/** Gera e edita, com proporção e resolução. */
export const nanoBanana: ImageModel = {
  id: 'google/gemini-nano-banana-2.1',
  name: 'Google: Nano Banana 2.1',
  created: 1791300825,
  supported_parameters: {
    resolution: { type: 'enum', values: ['1K', '2K', '4K'] },
    aspect_ratio: { type: 'enum', values: ['1:1', '2:3', '3:2', '4:3', '9:16', '16:9', '21:9'] },
    n: { type: 'range', min: 1, max: 1 },
    input_references: { type: 'range', min: 0, max: 14 },
  },
}

/** Gera e edita, com qualidade e proporção automática, sem faixas de resolução. */
export const gptImage: ImageModel = {
  id: 'openai/gpt-image-2.6-sunburst',
  name: 'OpenAI: GPT Image 2.6 Sunburst',
  created: 1793835357,
  supported_parameters: {
    aspect_ratio: { type: 'enum', values: ['1:1', '3:2', '2:3', '16:9', 'auto'] },
    quality: { type: 'enum', values: ['auto', 'low', 'medium', 'high'] },
    input_references: { type: 'range', min: 0, max: 16 },
  },
}

/** Só edita: exige ao menos uma imagem de referência. */
export const editOnly: ImageModel = {
  id: 'krea/k3-edit',
  name: 'Krea: K3 Edit',
  supported_parameters: {
    aspect_ratio: { type: 'enum', values: ['1:1', '16:9'] },
    input_references: { type: 'range', min: 1, max: 8 },
  },
}

/** Só gera a partir de texto: não aceita imagens de referência. */
export const textOnly: ImageModel = {
  id: 'recraft/recraft-v4.1-flash',
  name: 'Recraft: V4.1 Flash',
  supported_parameters: {
    aspect_ratio: { type: 'enum', values: ['1:1', '16:9'] },
  },
}

/** Aceita uma única referência (sem espaço para a imagem-guia da região). */
export const singleReference: ImageModel = {
  id: 'krea/krea-2-large',
  name: 'Krea: Krea 2 Large',
  supported_parameters: {
    input_references: { type: 'range', min: 0, max: 1 },
  },
}

export const DATA_URL = 'data:image/png;base64,AAAA'
