import { create } from 'zustand'
import { describeApiError, fetchHealth, fetchModelEndpoints, fetchModels } from '../lib/apiClient.ts'
import type { ImageModel, ModelEndpoint } from '../types/openrouter.ts'

interface ModelsState {
  models: ImageModel[]
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  /** null enquanto o servidor local ainda não respondeu. */
  keyConfigured: boolean | null
  /** null enquanto o servidor local ainda não respondeu. */
  replicateConfigured: boolean | null
  /** Provedores e preços por modelo, carregados sob demanda. */
  endpoints: Record<string, ModelEndpoint[] | 'loading' | 'error'>
}

export const useModels = create<ModelsState>(() => ({
  models: [],
  status: 'idle',
  error: null,
  keyConfigured: null,
  replicateConfigured: null,
  endpoints: {},
}))

export function findModel(modelId: string): ImageModel | undefined {
  return useModels.getState().models.find((model) => model.id === modelId)
}

export async function loadModels(refresh = false) {
  if (useModels.getState().status === 'loading') return
  useModels.setState({ status: 'loading', error: null })
  try {
    const health = await fetchHealth()
    useModels.setState({
      keyConfigured: health.keyConfigured,
      replicateConfigured: health.replicateConfigured ?? false,
    })
    try {
      const models = await fetchModels(refresh)
      useModels.setState({ models, status: 'ready', error: null })
    } catch (error) {
      useModels.setState({ status: 'error', error: describeApiError(error) })
    }
  } catch (error) {
    useModels.setState({ status: 'error', error: describeApiError(error) })
  }
}

export async function loadEndpoints(modelId: string) {
  const current = useModels.getState().endpoints[modelId]
  if (current && current !== 'error') return
  useModels.setState((state) => ({ endpoints: { ...state.endpoints, [modelId]: 'loading' } }))
  try {
    const endpoints = await fetchModelEndpoints(modelId)
    useModels.setState((state) => ({ endpoints: { ...state.endpoints, [modelId]: endpoints } }))
  } catch {
    useModels.setState((state) => ({ endpoints: { ...state.endpoints, [modelId]: 'error' } }))
  }
}
