import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { generateImage } from '../actions/ai.ts'
import { closeDialog, useEditor } from '../store/editor.ts'
import { Dialog } from './Dialog.tsx'
import { ModelOptions } from './ModelOptions.tsx'

/** Gera uma imagem a partir de texto. O resultado entra no histórico como um novo estado. */
export function GenerateDialog() {
  const [prompt, setPrompt] = useState('')
  const busy = useEditor((state) => state.busy !== null)
  const hasDoc = useEditor((state) => state.history.index >= 0)
  const canRun = prompt.trim().length > 0 && !busy

  const run = () => {
    if (!canRun) return
    closeDialog()
    void generateImage(prompt)
  }

  return (
    <Dialog
      title="Gerar imagem do zero"
      onClose={closeDialog}
      width={520}
      footer={
        <>
          <button type="button" className="btn" onClick={closeDialog}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={!canRun} onClick={run}>
            <Sparkles size={15} />
            Gerar
          </button>
        </>
      }
    >
      <div className="form">
        <label className="field">
          <span className="field-label">Prompt</span>
          <textarea
            className="textarea"
            rows={5}
            data-autofocus
            placeholder="Descreva a imagem: assunto, estilo, luz, enquadramento…"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                run()
              }
            }}
          />
        </label>
        <ModelOptions purpose="generate" showAspect />
        {hasDoc && (
          <p className="faint">
            A imagem gerada entra no histórico como um novo estado; a imagem atual continua acessível com Ctrl+Z.
          </p>
        )}
      </div>
    </Dialog>
  )
}
