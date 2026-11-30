import { useEffect } from 'react'
import {
  aspectChoices,
  effectiveAspect,
  modelChoices,
  qualityChoices,
  resolutionChoices,
  type Choice,
  type ModelPurpose,
} from '../lib/modelOptions.ts'
import { summarizePricing } from '../lib/models.ts'
import { openSettings } from '../store/editor.ts'
import { loadEndpoints, useModels } from '../store/models.ts'
import { MAX_FEATHER, updateSettings, useSettings } from '../store/settings.ts'

interface ModelOptionsProps {
  /** Para que o modelo será usado: define quais modelos aparecem. */
  purpose: ModelPurpose
  /** Mostra a proporção (só faz sentido ao gerar do zero). */
  showAspect?: boolean
  /** Mostra a suavização da borda (só faz sentido ao editar uma região). */
  showFeather?: boolean
  /** Mostra o atalho para a tela de configurações dos modelos. */
  showManage?: boolean
}

function SelectField(props: { label: string; value: string; choices: Choice[]; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      <select className="select" value={props.value} onChange={(event) => props.onChange(event.target.value)}>
        {props.choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Modelo e parâmetros de geração. Só aparecem os parâmetros que o modelo escolhido aceita. */
export function ModelOptions({
  purpose,
  showAspect = false,
  showFeather = false,
  showManage = false,
}: ModelOptionsProps) {
  const settings = useSettings()
  const models = useModels((state) => state.models)
  const modelId = purpose === 'generate' ? settings.generateModel : settings.editModel
  const model = models.find((item) => item.id === modelId)
  const endpoints = useModels((state) => state.endpoints[modelId])

  useEffect(() => {
    void loadEndpoints(modelId)
  }, [modelId])

  const aspects = showAspect ? aspectChoices(model) : []
  const resolutions = resolutionChoices(model)
  const qualities = qualityChoices(model)
  const pick = (choices: Choice[], value: string) =>
    choices.some((choice) => choice.value === value) ? value : 'auto'

  let price = ''
  if (Array.isArray(endpoints)) price = summarizePricing(endpoints)
  else if (endpoints === 'loading') price = 'Consultando preço…'

  return (
    <div className="model-options">
      <SelectField
        label="Modelo"
        value={modelId}
        choices={modelChoices(models, settings.enabledModels, purpose, modelId)}
        onChange={(value) => updateSettings(purpose === 'generate' ? { generateModel: value } : { editModel: value })}
      />
      {(price || showManage) && (
        <p className="model-price faint">
          {price}
          {price && showManage && ' · '}
          {showManage && (
            <button type="button" className="link" onClick={() => openSettings('models')}>
              Gerenciar modelos
            </button>
          )}
        </p>
      )}

      {(aspects.length > 0 || resolutions.length > 0 || qualities.length > 0) && (
        <div className="model-options-grid">
          {aspects.length > 0 && (
            <SelectField
              label="Proporção"
              value={effectiveAspect(model, settings.generateAspect) ?? ''}
              choices={aspects}
              onChange={(value) => updateSettings({ generateAspect: value })}
            />
          )}
          {resolutions.length > 0 && (
            <SelectField
              label="Resolução"
              value={pick(resolutions, settings.resolution)}
              choices={resolutions}
              onChange={(value) => updateSettings({ resolution: value })}
            />
          )}
          {qualities.length > 0 && (
            <SelectField
              label="Qualidade"
              value={pick(qualities, settings.quality)}
              choices={qualities}
              onChange={(value) => updateSettings({ quality: value })}
            />
          )}
        </div>
      )}

      {showFeather && (
        <label className="field">
          <span className="field-label">Suavização da borda da região</span>
          <span className="field-row">
            <input
              type="range"
              min={0}
              max={MAX_FEATHER}
              value={settings.feather}
              style={{ flex: 1 }}
              onChange={(event) => updateSettings({ feather: Number(event.target.value) })}
            />
            <span className="num feather-value">{settings.feather} px</span>
          </span>
        </label>
      )}
    </div>
  )
}
