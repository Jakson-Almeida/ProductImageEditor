import { useEffect } from 'react'
import { redo, undo } from '../actions/document.ts'
import { nudgeActiveLayer } from '../actions/layers.ts'
import { clearSelection, invertSelection, selectAll } from '../actions/selection.ts'
import {
  exportCommand,
  openDroppedFile,
  openImageCommand,
  openProjectCommand,
  saveAsCommand,
  saveCommand,
} from '../commands.ts'
import {
  fitToScreen,
  openDialog,
  openSettings,
  setBrushSize,
  setTool,
  useEditor,
  zoomIn,
  zoomOut,
} from '../store/editor.ts'
import { updateSettings, useSettings } from '../store/settings.ts'
import { TOOLS } from '../tools.ts'

function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable]') !== null
}

/** Atalhos com Ctrl (ou Cmd) que valem mesmo com o cursor em um campo de texto. */
const GLOBAL_COMMANDS: Record<string, () => void> = {
  o: openImageCommand,
  'shift+o': openProjectCommand,
  s: saveCommand,
  'shift+s': saveAsCommand,
  e: exportCommand,
  ',': () => openSettings(),
  g: () => {
    if (!useEditor.getState().busy) openDialog('generate')
  },
}

/** Atalhos com Ctrl que só valem fora de campos de texto (lá, o navegador edita o texto). */
const EDITOR_COMMANDS: Record<string, () => void> = {
  z: undo,
  'shift+z': redo,
  y: redo,
  a: selectAll,
  d: clearSelection,
  i: invertSelection,
  '=': () => zoomIn(),
  '+': () => zoomIn(),
  'shift+=': () => zoomIn(),
  'shift++': () => zoomIn(),
  '-': () => zoomOut(),
  '0': () => fitToScreen(),
  'shift+h': () => updateSettings({ showHistoryPanel: !useSettings.getState().showHistoryPanel }),
}

/** Liga os atalhos de teclado do editor e a colagem de imagens (Ctrl+V). */
export function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Com um diálogo aberto, o teclado pertence ao diálogo.
      if (useEditor.getState().dialog) return
      const typing = isTextField(event.target)
      const key = event.key.toLowerCase()

      if (event.ctrlKey || event.metaKey) {
        if (event.altKey) return
        const combo = event.shiftKey ? `shift+${key}` : key
        const command = GLOBAL_COMMANDS[combo] ?? (typing ? undefined : EDITOR_COMMANDS[combo])
        if (command) {
          event.preventDefault()
          command()
        }
        return
      }

      if (typing || event.altKey) return

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const { activeLayerId } = useEditor.getState()
        if (activeLayerId) {
          event.preventDefault()
          const step = event.shiftKey ? 10 : 1
          const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
          const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
          void nudgeActiveLayer(dx, dy)
          return
        }
      }

      const tool = TOOLS.find((item) => item.shortcut.toLowerCase() === key)
      if (tool) {
        setTool(tool.id)
        return
      }
      if (key === '[' || key === ']') {
        const { brushSize } = useEditor.getState()
        const step = Math.max(1, Math.round(brushSize * 0.15))
        setBrushSize(brushSize + (key === ']' ? step : -step))
      }
    }

    const onPaste = (event: ClipboardEvent) => {
      if (isTextField(event.target) || useEditor.getState().dialog) return
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      openDroppedFile(file)
    }

    // Um arquivo solto fora das áreas que o aceitam faria o navegador sair do editor para abri-lo.
    const blockFileDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files') || event.defaultPrevented) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'none'
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragover', blockFileDrop)
    window.addEventListener('drop', blockFileDrop)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', blockFileDrop)
      window.removeEventListener('drop', blockFileDrop)
    }
  }, [])
}
