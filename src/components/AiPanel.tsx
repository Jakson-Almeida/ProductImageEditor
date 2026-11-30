import { ChevronDown, SlidersHorizontal, Sparkles } from 'lucide-react'
import { useState } from 'react'

export function AiPanel() {
  const [prompt, setPrompt] = useState('')

  return (
    <section className="panel ai-panel" aria-label="Edição com IA">
      <header className="panel-header">
        <Sparkles size={16} className="panel-icon" />
        <h2>Edição com IA</h2>
      </header>

      <div className="panel-body">
        <textarea
          className="textarea prompt"
          rows={4}
          placeholder="Descreva o que gerar ou alterar…"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
        />
        <div className="ai-actions">
          <button type="button" className="btn btn-lg ai-options-btn" title="Modelo e opções" disabled>
            <SlidersHorizontal size={16} />
            <ChevronDown size={14} />
          </button>
          <button type="button" className="btn btn-primary btn-lg ai-generate" disabled>
            <Sparkles size={16} />
            Gerar
          </button>
        </div>
      </div>
    </section>
  )
}
