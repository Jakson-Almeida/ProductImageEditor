import { CircleDollarSign, Settings } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { formatUsd } from '../lib/models.ts'
import { buildMenus } from '../menus.ts'
import { DEFAULT_DOC_NAME, openSettings, useEditor } from '../store/editor.ts'
import { useSettings } from '../store/settings.ts'
import { recordsOnLocalDay, useUsage } from '../store/usage.ts'
import { Logo } from './Logo.tsx'

export function MenuBar() {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const docName = useEditor((state) => state.docName)
  // Consumo de hoje neste navegador (OpenRouter + Replicate estimado).
  const spentToday = useUsage((state) =>
    recordsOnLocalDay(state.records).reduce((total, record) => total + (record.cost ?? 0), 0),
  )
  // Reavalia os itens (habilitado/desabilitado) quando muda algo de que eles dependem.
  useEditor(useShallow((state) => [state.history, state.selection, state.busy, state.dirty]))
  useSettings(useShallow((state) => [state.aiPanelCollapsed, state.showHistoryPanel]))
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
                      role={typeof item.checked === 'boolean' ? 'menuitemcheckbox' : 'menuitem'}
                      aria-checked={typeof item.checked === 'boolean' ? item.checked : undefined}
                      className={`menu-item${item.checked ? ' checked' : ''}${typeof item.checked === 'boolean' ? ' toggle' : ''}`}
                      key={item.label}
                      disabled={item.disabled}
                      onClick={() => {
                        setOpenIndex(null)
                        item.run()
                      }}
                    >
                      {typeof item.checked === 'boolean' && (
                        <span className="menu-check" aria-hidden>
                          {item.checked ? '✓' : ''}
                        </span>
                      )}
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

      <button
        type="button"
        className="btn btn-ghost spend"
        title="Gasto de hoje neste navegador (OpenRouter + Replicate estimado). Clique para ver os detalhes."
        onClick={() => openSettings('usage')}
      >
        <CircleDollarSign size={15} />
        <span className="num">{formatUsd(spentToday)}</span>
      </button>
      <button
        type="button"
        className="icon-btn"
        title="Configurações (Ctrl+,)"
        aria-label="Configurações"
        onClick={() => openSettings()}
      >
        <Settings size={17} />
      </button>
    </header>
  )
}
