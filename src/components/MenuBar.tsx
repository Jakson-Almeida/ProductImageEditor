import { useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { buildMenus } from '../menus.ts'
import { DEFAULT_DOC_NAME, useEditor } from '../store/editor.ts'
import { Logo } from './Logo.tsx'

export function MenuBar() {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const docName = useEditor((state) => state.docName)
  // Reavalia os itens (habilitado/desabilitado) quando muda algo de que eles dependem.
  useEditor(useShallow((state) => [state.history, state.selection, state.busy, state.dirty]))
  const menus = buildMenus(useEditor.getState()).filter((menu) => menu.items.length > 0)

  useEffect(() => {
    if (openIndex === null) return
    const onPointerDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setOpenIndex(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenIndex(null)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [openIndex])

  return (
    <header className="menubar">
      <div className="brand">
        <Logo />
        <span className="brand-name">AI Studio</span>
      </div>

      <nav className="menus" ref={barRef} aria-label="Menu principal">
        {menus.map((menu, index) => (
          <div className="menu" key={menu.label}>
            <button
              type="button"
              className={`menu-title${openIndex === index ? ' open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={openIndex === index}
              onClick={() => setOpenIndex(openIndex === index ? null : index)}
              onPointerEnter={() => {
                if (openIndex !== null) setOpenIndex(index)
              }}
            >
              {menu.label}
            </button>
            {openIndex === index && (
              <div className="menu-list" role="menu">
                {menu.items.map((item, itemIndex) =>
                  item === 'separator' ? (
                    <div className="menu-separator" key={itemIndex} role="separator" />
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      key={item.label}
                      disabled={item.disabled}
                      onClick={() => {
                        setOpenIndex(null)
                        item.run()
                      }}
                    >
                      <span>{item.label}</span>
                      {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className="menubar-spacer" />

      <input
        className="docname"
        aria-label="Nome do projeto"
        title="Nome do projeto"
        value={docName}
        spellCheck={false}
        onChange={(event) => useEditor.setState({ docName: event.target.value, dirty: true })}
        onBlur={(event) => {
          if (!event.target.value.trim()) useEditor.setState({ docName: DEFAULT_DOC_NAME })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
        }}
      />
    </header>
  )
}
