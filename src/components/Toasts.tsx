import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { dismissToast, useEditor } from '../store/editor.ts'

const ICONS = { info: Info, success: CircleCheck, error: CircleAlert }

export function Toasts() {
  const toasts = useEditor((state) => state.toasts)
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.kind]
        return (
          <div className={`toast toast-${toast.kind}`} key={toast.id} role={toast.kind === 'error' ? 'alert' : 'status'}>
            <Icon size={16} className="toast-icon" />
            <span className="toast-message">{toast.message}</span>
            <button type="button" className="icon-btn toast-close" aria-label="Fechar" onClick={() => dismissToast(toast.id)}>
              <X size={14} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
