import { clearMask, fillMask, invertMask, measureMask, prepareMask } from '../lib/selection.ts'
import { getDocSize, useEditor } from '../store/editor.ts'

/** Recalcula os limites da seleção depois de qualquer alteração na máscara. */
export function commitSelection() {
  useEditor.setState((state) => ({ selection: measureMask(), maskVersion: state.maskVersion + 1 }))
}

export function selectAll() {
  const doc = getDocSize()
  if (!doc) return
  prepareMask(doc)
  fillMask()
  commitSelection()
}

export function clearSelection() {
  clearMask()
  commitSelection()
}

export function invertSelection() {
  const doc = getDocSize()
  if (!doc) return
  prepareMask(doc)
  invertMask()
  commitSelection()
}
