import { redo, undo } from './actions/document.ts'
import { clearSelection, invertSelection, selectAll } from './actions/selection.ts'
import {
  exportCommand,
  newProjectCommand,
  openImageCommand,
  openProjectCommand,
  saveAsCommand,
  saveCommand,
} from './commands.ts'
import {
  fitToScreen,
  openDialog,
  openSettings,
  setZoom,
  zoomIn,
  zoomOut,
  type EditorState,
} from './store/editor.ts'
import { canRedo, canUndo } from './store/history.ts'
import { updateSettings, useSettings } from './store/settings.ts'

export interface MenuItem {
  label: string
  shortcut?: string
  disabled?: boolean
  /** Item de menu tipo interruptor (ex.: painéis). */
  checked?: boolean
  run: () => void
}

export type MenuEntry = MenuItem | 'separator'

export interface MenuDefinition {
  label: string
  items: MenuEntry[]
}

export function buildMenus(state: EditorState): MenuDefinition[] {
  const hasDoc = state.history.index >= 0
  const settings = useSettings.getState()
  return [
    {
      label: 'Arquivo',
      items: [
        { label: 'Novo projeto', run: newProjectCommand },
        { label: 'Abrir imagem…', shortcut: 'Ctrl+O', run: openImageCommand },
        { label: 'Abrir projeto…', shortcut: 'Ctrl+Shift+O', run: openProjectCommand },
        'separator',
        { label: 'Salvar projeto', shortcut: 'Ctrl+S', disabled: !hasDoc, run: saveCommand },
        { label: 'Salvar projeto como…', shortcut: 'Ctrl+Shift+S', disabled: !hasDoc, run: saveAsCommand },
        'separator',
        { label: 'Exportar imagem…', shortcut: 'Ctrl+E', disabled: !hasDoc, run: exportCommand },
      ],
    },
    {
      label: 'Editar',
      items: [
        { label: 'Desfazer', shortcut: 'Ctrl+Z', disabled: !canUndo(state.history), run: undo },
        { label: 'Refazer', shortcut: 'Ctrl+Y', disabled: !canRedo(state.history), run: redo },
        'separator',
        { label: 'Selecionar tudo', shortcut: 'Ctrl+A', disabled: !hasDoc, run: selectAll },
        { label: 'Limpar seleção', shortcut: 'Ctrl+D', disabled: !state.selection, run: clearSelection },
        { label: 'Inverter seleção', shortcut: 'Ctrl+I', disabled: !hasDoc, run: invertSelection },
        'separator',
        { label: 'Configurações…', shortcut: 'Ctrl+,', run: () => openSettings() },
      ],
    },
    {
      label: 'Imagem',
      items: [
        {
          label: 'Gerar imagem do zero…',
          shortcut: 'Ctrl+G',
          disabled: state.busy !== null,
          run: () => openDialog('generate'),
        },
        {
          label: 'Remover fundo…',
          disabled: !hasDoc || state.busy !== null,
          run: () => openDialog('rembg'),
        },
        {
          label: 'Ampliar imagem…',
          disabled: !hasDoc || state.busy !== null,
          run: () => openDialog('upscale'),
        },
      ],
    },
    {
      label: 'Visualizar',
      items: [
        { label: 'Aproximar', shortcut: 'Ctrl++', disabled: !hasDoc, run: () => zoomIn() },
        { label: 'Afastar', shortcut: 'Ctrl+-', disabled: !hasDoc, run: () => zoomOut() },
        'separator',
        { label: 'Ajustar à tela', shortcut: 'Ctrl+0', disabled: !hasDoc, run: () => fitToScreen() },
        { label: 'Tamanho real (100%)', disabled: !hasDoc, run: () => setZoom(1) },
        'separator',
        {
          label: 'Edição com IA',
          checked: !settings.aiPanelCollapsed,
          run: () => updateSettings({ aiPanelCollapsed: !useSettings.getState().aiPanelCollapsed }),
        },
        {
          label: 'Histórico',
          shortcut: 'Ctrl+Shift+H',
          checked: settings.showHistoryPanel,
          run: () => updateSettings({ showHistoryPanel: !useSettings.getState().showHistoryPanel }),
        },
      ],
    },
    {
      label: 'Ajuda',
      items: [
        { label: 'Atalhos de teclado', run: () => openDialog('shortcuts') },
        { label: 'Sobre o AI Studio', run: () => openDialog('about') },
      ],
    },
  ]
}
