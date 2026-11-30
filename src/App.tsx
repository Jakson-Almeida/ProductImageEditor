import { AiPanel } from './components/AiPanel.tsx'
import { CanvasView } from './components/CanvasView.tsx'
import { AboutDialog, ShortcutsDialog } from './components/HelpDialogs.tsx'
import { MenuBar } from './components/MenuBar.tsx'
import { OptionsBar } from './components/OptionsBar.tsx'
import { StatusBar } from './components/StatusBar.tsx'
import { Toasts } from './components/Toasts.tsx'
import { Toolbox } from './components/Toolbox.tsx'
import { useEditor } from './store/editor.ts'

export default function App() {
  const dialog = useEditor((state) => state.dialog)

  return (
    <div className="app">
      <MenuBar />
      <OptionsBar />
      <div className="workspace">
        <Toolbox />
        <CanvasView />
        <aside className="sidepanel">
          <AiPanel />
        </aside>
      </div>
      <StatusBar />

      {dialog === 'shortcuts' && <ShortcutsDialog />}
      {dialog === 'about' && <AboutDialog />}
      <Toasts />
    </div>
  )
}
