import { useMemo, useState } from 'react'
import { upscaleImage } from '../actions/upscale.ts'
import {
  clampUpscaleScale,
  MAX_UPSCALE_SCALE,
  MIN_UPSCALE_SCALE,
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
  const busy = useEditor((state) => state.busy !== null)
  const replicateConfigured = useModels((state) => state.replicateConfigured)
  const [scale, setScale] = useState(2)
  const [custom, setCustom] = useState('2')
  const [faceEnhance, setFaceEnhance] = useState(false)

  const doc = entry ? { width: entry.width, height: entry.height } : null
  const factor = clampUpscaleScale(scale)
  const target = doc ? scaledSize(doc, factor) : null
  const blocked = doc ? upscaleBlockedReason(doc, factor) : 'Abra uma imagem primeiro.'
  const hasLayers = Boolean(entry?.layers?.some((layer) => layer.visible))

  const presets = useMemo(() => [...UPSCALE_PRESETS], [])

  if (!entry || !doc || !target) return null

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
          Tamanho atual:{' '}
          <span className="muted num">
            {doc.width} × {doc.height} px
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
            {target.width} × {target.height} px
          </strong>{' '}
          ({formatScale(factor)})
          {blocked ? (
            <>
              <br />
              {blocked}
            </>
          ) : null}
          {hasLayers && !blocked ? (
            <>
              <br />
              As camadas visíveis serão mescladas na imagem principal antes de ampliar.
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
