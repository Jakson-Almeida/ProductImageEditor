import * as documentActions from './actions/document.ts'
import * as selectionActions from './actions/selection.ts'
import * as selection from './lib/selection.ts'
import * as editor from './store/editor.ts'

/*
 * Ganchos de depuração, carregados só em desenvolvimento (npm run dev).
 * Permitem inspecionar e dirigir o editor pelo console: window.__aiStudio
 */
const hooks = { useEditor: editor.useEditor, editor, documentActions, selectionActions, selection }

declare global {
  interface Window {
    __aiStudio?: typeof hooks
  }
}

window.__aiStudio = hooks
