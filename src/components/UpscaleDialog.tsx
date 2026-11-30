import { useMemo, useState } from 'react'
import { upscaleImage } from '../actions/upscale.ts'
import {
  clampUpscaleScale,
  MAX_UPSCALE_SCALE,
  MIN_UPSCALE_SCALE,
  resolveUpscaleTarget,
  scaledSize,
  UPSCALE_PRESETS,
  upscaleBlockedReason,
} from '../lib/upscale.ts'
import { closeDialog, selectCurrentEntry, useEditor } from '../store/editor.ts'
import { useModels } from '../store/models.ts'
import { Dialog } from './Dialog.tsx'

function formatScale(scale: number): string {
  const text = Number.isInteger(scale) ? String(scale) : String(scale).replace('.', ',')
  return `${text}×`
}

export function UpscaleDialog() {
  const entry = useEditor(selectCurrentEntry)
  const activeLayerId = useEditor((state) => state.activeLayerId)
  const busy = useEditor((state) => state.busy !== null)
  const replicateConfigured = useModels((state) => state.replicateConfigured)
  const [scale, setScale] = useState(2)
  const [custom, setCustom] = useState('2')
  const [faceEnhance, setFaceEnhance] = useState(false)

  const target = entry ? resolveUpscaleTarget(entry, activeLayerId) : null
  const factor = clampUpscaleScale(scale)
  const resultSize = target ? scaledSize(target, factor) : null
  const blocked = target ? upscaleBlockedReason(target, factor) : 'Abra uma imagem primeiro.'

  const presets = useMemo(() => [...UPSCALE_PRESETS], [])

  if (!entry || !target || !resultSize) return null

  const applyScale = (value: number) => {
    const next = clampUpscaleScale(value)
    setScale(next)
    setCustom(String(next))
  }

  const run = async () => {
    if (blocked) return
    closeDialog()
    await upscaleImage({ scale: factor, faceEnhance })
  }

  return (
    <Dialog title="Ampliar imagem" onClose={closeDialog} width={440}>
      <div className="form">
        {replicateConfigured === false && (
          <p className="notice notice-error">
            Chave da Replicate não configurada. Defina <code>REPLICATE_API_KEY</code> no arquivo <code>.env</code> e
            reinicie o servidor.
          </p>
        )}

        <p className="faint">
          Alvo:{' '}
          <span className="muted">{target.label}</span>
          {' · '}
          <span className="muted num">
            {target.width} × {target.height} px
          </span>
        </p>

        <fieldset className="field">
          <legend className="field-label">Fator de escala</legend>
          <div className="upscale-presets">
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`btn${factor === preset ? ' btn-primary' : ''}`}
                onClick={() => applyScale(preset)}
              >
                {formatScale(preset)}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Personalizado (1–10)</span>
            <input
              className="input"
              type="number"
              min={MIN_UPSCALE_SCALE}
              max={MAX_UPSCALE_SCALE}
              step={0.1}
              value={custom}
              onChange={(event) => {
                setCustom(event.target.value)
                const value = Number(event.target.value.replace(',', '.'))
                if (Number.isFinite(value)) setScale(value)
              }}
            />
          </label>
        </fieldset>

        <label className="choice choice-check">
          <input type="checkbox" checked={faceEnhance} onChange={(event) => setFaceEnhance(event.target.checked)} />
          <span>Melhorar rostos (GFPGAN)</span>
          <span className="faint choice-hint">Útil em retratos; em produtos ou ilustrações pode suavizar demais.</span>
        </label>

        <p className={blocked ? 'notice notice-error' : 'notice'}>
          Resultado:{' '}
          <strong className="num">
            {resultSize.width} × {resultSize.height} px
          </strong>{' '}
          ({formatScale(factor)})
          {blocked ? (
            <>
              <br />
              {blocked}
            </>
          ) : null}
          {!blocked && target.kind === 'layer' ? (
            <>
              <br />
              Só esta camada será ampliada; a imagem principal e as demais camadas permanecem.
            </>
          ) : null}
          {!blocked && target.kind === 'base' && (entry.layers?.length ?? 0) > 0 ? (
            <>
              <br />
              A imagem principal será ampliada; as outras camadas acompanham a escala (posição e tamanho).
            </>
          ) : null}
        </p>

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={closeDialog}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || replicateConfigured === false || Boolean(blocked)}
            onClick={() => void run()}
          >
            Ampliar
          </button>
        </div>
      </div>
    </Dialog>
  )
}
