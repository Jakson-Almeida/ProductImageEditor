import { useState } from 'react'
import { removeBackground, type RemoveBgDestination, type RemoveBgScope } from '../actions/rembg.ts'
import { closeDialog, useEditor } from '../store/editor.ts'
import { useModels } from '../store/models.ts'
import { Dialog } from './Dialog.tsx'

export function RemoveBgDialog() {
  const hasSelection = useEditor((state) => state.selection !== null)
  const busy = useEditor((state) => state.busy !== null)
  const replicateConfigured = useModels((state) => state.replicateConfigured)
  const [scope, setScope] = useState<RemoveBgScope>(hasSelection ? 'selection' : 'image')
  const [destination, setDestination] = useState<RemoveBgDestination>('layer')

  const run = async () => {
    closeDialog()
    await removeBackground({ scope, destination })
  }

  return (
    <Dialog title="Remover fundo" onClose={closeDialog} width={420}>
      <div className="form">
        {replicateConfigured === false && (
          <p className="notice notice-error">
            Chave da Replicate não configurada. Defina <code>REPLICATE_API_KEY</code> no arquivo <code>.env</code> e
            reinicie o servidor.
          </p>
        )}

        <fieldset className="field">
          <legend className="field-label">Aplicar em</legend>
          <label className="choice">
            <input
              type="radio"
              name="rembg-scope"
              checked={scope === 'image'}
              onChange={() => setScope('image')}
            />
            <span>Imagem inteira</span>
          </label>
          <label className="choice">
            <input
              type="radio"
              name="rembg-scope"
              checked={scope === 'selection'}
              disabled={!hasSelection}
              onChange={() => setScope('selection')}
            />
            <span>Só a seleção{!hasSelection ? ' (nenhuma seleção)' : ''}</span>
          </label>
        </fieldset>

        <fieldset className="field">
          <legend className="field-label">Resultado</legend>
          <label className="choice">
            <input
              type="radio"
              name="rembg-dest"
              checked={destination === 'layer'}
              onChange={() => setDestination('layer')}
            />
            <span>Nova camada sobreposta</span>
            <span className="faint choice-hint">
              O fundo original permanece. Você pode mover o recorte com a ferramenta Mão.
            </span>
          </label>
          <label className="choice">
            <input
              type="radio"
              name="rembg-dest"
              checked={destination === 'main'}
              onChange={() => setDestination('main')}
            />
            <span>Aplicar na imagem principal</span>
            <span className="faint choice-hint">Substitui os pixels (ou a seleção) por um PNG transparente.</span>
          </label>
        </fieldset>

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={closeDialog}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || replicateConfigured === false || (scope === 'selection' && !hasSelection)}
            onClick={() => void run()}
          >
            Remover fundo
          </button>
        </div>
      </div>
    </Dialog>
  )
}
