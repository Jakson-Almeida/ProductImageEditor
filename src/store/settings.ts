import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ExportFormat } from '../lib/exportImage.ts'
import { DEFAULT_ENABLED_MODELS, DEFAULT_MODEL_ID } from '../lib/models.ts'

export const MAX_FEATHER = 64

export interface SettingsState {
  /** Modelos que aparecem nos seletores do editor. */
  enabledModels: string[]
  /** Modelo padrão para gerar imagens do zero. */
  generateModel: string
  /** Modelo padrão para editar a imagem ou uma região. */
  editModel: string
  /** Proporção das imagens geradas do zero. */
  generateAspect: string
  /** "auto" acompanha o tamanho do documento (até 2K); senão, uma faixa como "1K" ou "4K". */
  resolution: string
  /** "auto" deixa o provedor decidir. */
  quality: string
  /** Largura, em pixels, da transição suave na borda de uma edição por região. */
  feather: number
  /** Últimas opções usadas ao exportar. */
  exportFormat: ExportFormat
  exportQuality: number
  /** Painel "Edição com IA" recolhido (só o cabeçalho). */
  aiPanelCollapsed: boolean
  /** Painel de histórico visível (desligado por padrão). */
  showHistoryPanel: boolean
}

export const DEFAULT_SETTINGS: SettingsState = {
  enabledModels: DEFAULT_ENABLED_MODELS,
  generateModel: DEFAULT_MODEL_ID,
  editModel: DEFAULT_MODEL_ID,
  generateAspect: '1:1',
  resolution: 'auto',
  quality: 'auto',
  feather: 12,
  exportFormat: 'png',
  exportQuality: 92,
  aiPanelCollapsed: false,
  showHistoryPanel: false,
}

export const useSettings = create<SettingsState>()(
  persist(() => ({ ...DEFAULT_SETTINGS }), {
    name: 'ai-studio:settings',
    version: 2,
    migrate: (persisted) => {
      const state = (persisted ?? {}) as Partial<SettingsState>
      return {
        ...DEFAULT_SETTINGS,
        ...state,
        aiPanelCollapsed: state.aiPanelCollapsed ?? false,
        showHistoryPanel: state.showHistoryPanel ?? false,
      }
    },
  }),
)

export function updateSettings(patch: Partial<SettingsState>) {
  useSettings.setState(patch)
}

export function setModelEnabled(modelId: string, enabled: boolean) {
  const { enabledModels } = useSettings.getState()
  const next = enabledModels.filter((id) => id !== modelId)
  if (enabled) next.push(modelId)
  useSettings.setState({ enabledModels: next })
}

export function resetSettings() {
  useSettings.setState({ ...DEFAULT_SETTINGS })
}
