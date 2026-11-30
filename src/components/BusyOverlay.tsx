import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cancelGeneration } from '../actions/ai.ts'
import { cancelRemoveBackground } from '../actions/rembg.ts'
import { cancelUpscale } from '../actions/upscale.ts'
import { useEditor } from '../store/editor.ts'

function cancelBusy() {
  cancelGeneration()
  cancelRemoveBackground()
  cancelUpscale()
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Cartão exibido sobre a área de trabalho enquanto uma geração está em andamento. */
export function BusyOverlay() {
  const busy = useEditor((state) => state.busy)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [busy])

  if (!busy) return null
  return (
    <div className="busy" role="status">
      <LoaderCircle size={18} className="spin busy-icon" />
      <div className="busy-text">
        <strong>{busy.label}</strong>
        <span className="muted num">
          {formatElapsed(now - busy.startedAt)}
          {/fundo|ampliando/i.test(busy.label)
            ? ' · costuma levar poucos segundos'
            : ' · pode levar um ou dois minutos'}
        </span>
      </div>
      <button type="button" className="btn" onClick={cancelBusy}>
        Cancelar
      </button>
    </div>
  )
}
