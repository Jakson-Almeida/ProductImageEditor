import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { generateImage, type GenerateDestination } from '../actions/ai.ts'
import { closeDialog, useEditor } from '../store/editor.ts'
import { Dialog } from './Dialog.tsx'
import { ModelOptions } from './ModelOptions.tsx'

/** Gera uma imagem a partir de texto. Pode substituir o documento ou virar uma camada. */
export function GenerateDialog() {
  const [prompt, setPrompt] = useState('')
  const busy = useEditor((state) => state.busy !== null)
  const hasDoc = useEditor((state) => state.history.index >= 0)
  const [destination, setDestination] = useState<GenerateDestination>(hasDoc ? 'layer' : 'main')
  const canRun = prompt.trim().length > 0 && !busy

  const run = () => {
    if (!canRun) return
    closeDialog()
    void generateImage(prompt, [], { destination: hasDoc ? destination : 'main' })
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
          <fieldset className="field">
            <legend className="field-label">Resultado</legend>
            <label className="choice">
              <input
                type="radio"
                name="generate-dest"
                checked={destination === 'layer'}
                onChange={() => setDestination('layer')}
              />
              <span>Nova camada sobreposta</span>
              <span className="faint choice-hint">
                A imagem principal permanece. A geração vira uma camada que você pode mover com a Mão.
              </span>
            </label>
            <label className="choice">
              <input
                type="radio"
                name="generate-dest"
                checked={destination === 'main'}
                onChange={() => setDestination('main')}
              />
              <span>Nova imagem principal</span>
              <span className="faint choice-hint">
                Substitui o documento atual (as camadas são limpas). O estado anterior continua no histórico (Ctrl+Z).
              </span>
            </label>
          </fieldset>
        )}
      </div>
    </Dialog>
  )
}
