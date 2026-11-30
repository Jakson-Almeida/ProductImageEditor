import { useEffect } from 'react'
import { initPersistence } from './actions/project.ts'
import { AiPanel } from './components/AiPanel.tsx'
import { BusyOverlay } from './components/BusyOverlay.tsx'
import { CanvasView } from './components/CanvasView.tsx'
import { ExportDialog } from './components/ExportDialog.tsx'
import { GenerateDialog } from './components/GenerateDialog.tsx'
import { AboutDialog, ShortcutsDialog } from './components/HelpDialogs.tsx'
import { HistoryPanel } from './components/HistoryPanel.tsx'
import { LayersPanel } from './components/LayersPanel.tsx'
import { MenuBar } from './components/MenuBar.tsx'
import { RemoveBgDialog } from './components/RemoveBgDialog.tsx'
import { UpscaleDialog } from './components/UpscaleDialog.tsx'
import { OptionsBar } from './components/OptionsBar.tsx'
import { SettingsDialog } from './components/SettingsDialog.tsx'
import { StatusBar } from './components/StatusBar.tsx'
import { Toasts } from './components/Toasts.tsx'
import { Toolbox } from './components/Toolbox.tsx'
import { useShortcuts } from './hooks/useShortcuts.ts'
import { useEditor } from './store/editor.ts'
import { loadModels } from './store/models.ts'
import { useSettings } from './store/settings.ts'

export default function App() {
  const dialog = useEditor((state) => state.dialog)
  const showHistoryPanel = useSettings((state) => state.showHistoryPanel)
  const aiPanelCollapsed = useSettings((state) => state.aiPanelCollapsed)

  useShortcuts()

  useEffect(() => {
    void loadModels()
    void initPersistence()
  }, [])

  return (
    <div className="app">
      <MenuBar />
      <OptionsBar />
      <div className="workspace">
        <Toolbox />
        <div className="stage-wrap">
          <CanvasView />
          <BusyOverlay />
        </div>
        <aside
          className={`sidepanel${aiPanelCollapsed ? ' ai-collapsed' : ''}${showHistoryPanel ? '' : ' history-hidden'}`}
        >
          <AiPanel />
          <LayersPanel />
          {showHistoryPanel && <HistoryPanel />}
        </aside>
      </div>
      <StatusBar />

      {dialog === 'generate' && <GenerateDialog />}
      {dialog === 'rembg' && <RemoveBgDialog />}
      {dialog === 'upscale' && <UpscaleDialog />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'shortcuts' && <ShortcutsDialog />}
      {dialog === 'about' && <AboutDialog />}
      <Toasts />
    </div>
  )
}
