import * as aiActions from './actions/ai.ts'
import * as documentActions from './actions/document.ts'
import * as layerActions from './actions/layers.ts'
import * as projectActions from './actions/project.ts'
import * as rembgActions from './actions/rembg.ts'
import * as upscaleActions from './actions/upscale.ts'
import * as selectionActions from './actions/selection.ts'
import * as projectFile from './lib/projectFile.ts'
import * as selection from './lib/selection.ts'
import * as editor from './store/editor.ts'
import * as models from './store/models.ts'
import * as references from './store/references.ts'
import * as settings from './store/settings.ts'
import * as usage from './store/usage.ts'

/*
 * Ganchos de depuração, carregados só em desenvolvimento (npm run dev).
 * Permitem inspecionar e dirigir o editor pelo console: window.__aiStudio
 */
const hooks = {
  useEditor: editor.useEditor,
  editor,
  models,
  references,
  settings,
  usage,
  aiActions,
  documentActions,
  layerActions,
  rembgActions,
  upscaleActions,
  projectActions,
  selectionActions,
  projectFile,
  selection,
}

declare global {
  interface Window {
    __aiStudio?: typeof hooks
  }
}

window.__aiStudio = hooks
