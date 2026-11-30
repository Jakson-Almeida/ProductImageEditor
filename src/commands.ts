import { newProject, openImageFile } from './actions/document.ts'
import {
  forgetProjectFile,
  isProjectFile,
  openProjectFile,
  pickAndOpenProject,
  saveProject,
  saveProjectAs,
} from './actions/project.ts'
import { pickFile } from './lib/files.ts'
import { notify, notifyError, openDialog, useEditor } from './store/editor.ts'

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

/** Abre um arquivo solto ou colado na janela: projeto (.aistudio) ou imagem. */
export function openDroppedFile(file: File) {
  guard(() => (isProjectFile(file) ? openProjectFile(file) : openImageFile(file)))
}

export function openProjectCommand() {
  guard(pickAndOpenProject)
}

export function saveCommand() {
  guard(saveProject)
}

export function saveAsCommand() {
  guard(saveProjectAs)
}

export function exportCommand() {
  if (useEditor.getState().history.index < 0) {
    notify('Abra ou gere uma imagem antes de exportar.')
    return
  }
  openDialog('export')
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
  forgetProjectFile()
  guard(newProject)
}
