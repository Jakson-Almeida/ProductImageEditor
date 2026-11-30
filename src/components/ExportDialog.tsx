import { Download, Link, Unlink } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  effectiveBackground,
  EXPORT_FORMATS,
  exportFileName,
  MAX_EXPORT_SIDE,
  renderExport,
  scalePercent,
  sizeFromScale,
  sizeFromSide,
  type ExportFormat,
  type ExportOptions,
} from '../lib/exportImage.ts'
import { formatBytes, safeFileName, saveBlobAs } from '../lib/files.ts'
import { flattenEntry } from '../lib/layers.ts'
import { closeDialog, notify, notifyError, selectCurrentEntry, useEditor } from '../store/editor.ts'
import { updateSettings, useSettings } from '../store/settings.ts'
import type { HistoryEntry, Size } from '../types/editor.ts'
import { Dialog } from './Dialog.tsx'

const SCALE_PRESETS = [25, 50, 100, 200]
const FORMAT_HINTS: Record<ExportFormat, string> = {
  png: 'Sem perdas e com transparência. Arquivos maiores.',
  jpeg: 'Arquivos pequenos, ideal para fotos. Sem transparência.',
  webp: 'Arquivos menores que JPEG, com transparência.',
}

export function ExportDialog() {
  const entry = useEditor(selectCurrentEntry)
  if (!entry) return null
  return <ExportForm entry={entry} />
}

function ExportForm({ entry }: { entry: HistoryEntry }) {
  const doc: Size = { width: entry.width, height: entry.height }
  const format = useSettings((state) => state.exportFormat)
  const quality = useSettings((state) => state.exportQuality)
  const info = EXPORT_FORMATS[format]

  const [name, setName] = useState(() => safeFileName(useEditor.getState().docName))
  const [size, setSize] = useState<Size>(doc)
  const [locked, setLocked] = useState(true)
  const [keepAlpha, setKeepAlpha] = useState(true)
  const [color, setColor] = useState('#ffffff')
  const [estimate, setEstimate] = useState<number | 'pending' | 'error'>('pending')
  const [saving, setSaving] = useState(false)

  const valid = size.width >= 1 && size.height >= 1
  const background = info.alpha && keepAlpha ? null : color
  const options: ExportOptions = { format, quality, width: size.width, height: size.height, background }
  const fileName = exportFileName(safeFileName(name), format)

  // Tamanho estimado do arquivo, recalculado pouco depois de cada mudança.
  useEffect(() => {
    if (!valid) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const flat = await flattenEntry(entry)
        const blob = await renderExport(flat, {
          format,
          quality,
          width: size.width,
          height: size.height,
          background,
        })
        if (!cancelled) setEstimate(blob.size)
      } catch {
        if (!cancelled) setEstimate('error')
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [entry, format, quality, size.width, size.height, background, valid])

  const changeSide = (side: 'width' | 'height', text: string) => {
    setEstimate('pending')
    const value = Math.min(MAX_EXPORT_SIDE, Math.max(0, Math.round(Number(text) || 0)))
    if (value === 0) setSize({ ...size, [side]: 0 })
    else if (locked) setSize(sizeFromSide(doc, side, value))
    else setSize({ ...size, [side]: value })
  }

  const changeScale = (percent: number) => {
    setEstimate('pending')
    setSize(sizeFromScale(doc, percent))
  }

  const toggleLock = () => {
    if (!locked && size.width >= 1) setSize(sizeFromSide(doc, 'width', size.width))
    setLocked(!locked)
  }

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    try {
      const saved = await saveBlobAs(async () => renderExport(await flattenEntry(entry), options), fileName, {
        description: `Imagem ${info.label}`,
        accept: { [info.mime]: [`.${info.extension}`] },
      })
      if (!saved) return
      notify(`Imagem exportada: ${saved.fileName} (${formatBytes(saved.blob.size)}).`, 'success')
      closeDialog()
    } catch (error) {
      notifyError(error)
    } finally {
      setSaving(false)
    }
  }

  let estimateText = 'calculando…'
  if (!valid) estimateText = 'informe a largura e a altura'
  else if (estimate === 'error') estimateText = 'não foi possível calcular'
  else if (typeof estimate === 'number') estimateText = formatBytes(estimate)

  return (
    <Dialog
      title="Exportar imagem"
      onClose={closeDialog}
      width={480}
      locked={saving}
      footer={
        <>
          <span className="export-estimate muted num">Tamanho do arquivo: {estimateText}</span>
          <button type="button" className="btn" disabled={saving} onClick={closeDialog}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={!valid || saving} onClick={() => void save()}>
            <Download size={15} />
            Exportar
          </button>
        </>
      }
    >
      <div className="form">
        <label className="field">
          <span className="field-label">Nome do arquivo</span>
          <span className="field-row">
            <input
              className="input"
              data-autofocus
              value={name}
              spellCheck={false}
              onChange={(event) => setName(event.target.value)}
            />
            <span className="muted">.{info.extension}</span>
          </span>
        </label>

        <div className="field">
          <span className="field-label">Formato</span>
          <div className="segmented" role="radiogroup" aria-label="Formato">
            {(Object.keys(EXPORT_FORMATS) as ExportFormat[]).map((id) => (
              <button
                type="button"
                key={id}
                role="radio"
                aria-checked={format === id}
                className={format === id ? 'active' : ''}
                onClick={() => {
                  setEstimate('pending')
                  updateSettings({ exportFormat: id })
                }}
              >
                {EXPORT_FORMATS[id].label}
              </button>
            ))}
          </div>
          <span className="faint">{FORMAT_HINTS[format]}</span>
        </div>

        {info.lossy && (
          <label className="field">
            <span className="field-label">Qualidade</span>
            <span className="field-row">
              <input
                type="range"
                min={1}
                max={100}
                value={quality}
                style={{ flex: 1 }}
                onChange={(event) => {
                  setEstimate('pending')
                  updateSettings({ exportQuality: Number(event.target.value) })
                }}
              />
              <span className="num export-quality">{quality}%</span>
            </span>
          </label>
        )}

        <div className="field">
          <span className="field-label">
            Dimensões (original: {doc.width} × {doc.height} px)
          </span>
          <div className="field-row">
            <input
              className="input num"
              type="number"
              min={1}
              max={MAX_EXPORT_SIDE}
              aria-label="Largura"
              value={size.width || ''}
              onChange={(event) => changeSide('width', event.target.value)}
            />
            <span className="muted">×</span>
            <input
              className="input num"
              type="number"
              min={1}
              max={MAX_EXPORT_SIDE}
              aria-label="Altura"
              value={size.height || ''}
              onChange={(event) => changeSide('height', event.target.value)}
            />
            <span className="muted">px</span>
            <button
              type="button"
              className={`icon-btn${locked ? ' active' : ''}`}
              title={locked ? 'Proporção travada' : 'Proporção livre'}
              aria-label="Travar proporção"
              aria-pressed={locked}
              onClick={toggleLock}
            >
              {locked ? <Link size={15} /> : <Unlink size={15} />}
            </button>
          </div>
          <div className="field-row export-scales">
            <span className="muted">Escala:</span>
            {SCALE_PRESETS.map((percent) => (
              <button
                type="button"
                key={percent}
                className={`btn chip${valid && locked && scalePercent(doc, size) === percent ? ' active' : ''}`}
                onClick={() => changeScale(percent)}
              >
                {percent}%
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">Fundo</span>
          <div className="field-row">
            {info.alpha && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={keepAlpha}
                  onChange={(event) => {
                    setEstimate('pending')
                    setKeepAlpha(event.target.checked)
                  }}
                />
                Manter transparência
              </label>
            )}
            {effectiveBackground(options) !== null && (
              <label className="check">
                <input
                  type="color"
                  className="color-input"
                  value={color}
                  onChange={(event) => {
                    setEstimate('pending')
                    setColor(event.target.value)
                  }}
                />
                Cor de fundo para áreas transparentes
              </label>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
