import { useEffect } from 'react'
import { AiPanel } from './components/AiPanel.tsx'
import { BusyOverlay } from './components/BusyOverlay.tsx'
import { CanvasView } from './components/CanvasView.tsx'
import { GenerateDialog } from './components/GenerateDialog.tsx'
import { AboutDialog, ShortcutsDialog } from './components/HelpDialogs.tsx'
import { MenuBar } from './components/MenuBar.tsx'
import { OptionsBar } from './components/OptionsBar.tsx'
import { StatusBar } from './components/StatusBar.tsx'
import { Toasts } from './components/Toasts.tsx'
import { Toolbox } from './components/Toolbox.tsx'
import { useEditor } from './store/editor.ts'
import { loadModels } from './store/models.ts'

export default function App() {
  const dialog = useEditor((state) => state.dialog)

  useEffect(() => {
    void loadModels()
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
        <aside className="sidepanel">
          <AiPanel />
        </aside>
      </div>
      <StatusBar />

      {dialog === 'generate' && <GenerateDialog />}
      {dialog === 'shortcuts' && <ShortcutsDialog />}
      {dialog === 'about' && <AboutDialog />}
      <Toasts />
    </div>
  )
}
