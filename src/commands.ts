import { newProject, openImageFile } from './actions/document.ts'
import { pickFile } from './lib/files.ts'
import { notifyError, useEditor } from './store/editor.ts'

/*
 * Comandos acionados por menus, botões e atalhos. Cada um trata os próprios
 * erros, então quem chama não precisa de try/catch.
 */

/** Executa uma ação assíncrona mostrando qualquer falha como aviso na tela. */
export function guard(action: () => Promise<unknown> | unknown) {
  Promise.resolve()
    .then(action)
    .catch((error: unknown) => notifyError(error))
}

export function openImageCommand() {
  guard(async () => {
    const file = await pickFile('image/*')
    if (file) await openImageFile(file)
  })
}

/** Abre um arquivo solto ou colado na janela. */
export function openDroppedFile(file: File) {
  guard(() => openImageFile(file))
}

export function newProjectCommand() {
  const { history, dirty } = useEditor.getState()
  if (
    history.entries.length > 0 &&
    dirty &&
    !window.confirm('Começar um novo projeto? As alterações que não foram salvas em arquivo serão perdidas.')
  ) {
    return
  }
  guard(newProject)
}
