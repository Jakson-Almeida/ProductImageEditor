import { closeDialog } from '../store/editor.ts'
import { TOOLS } from '../tools.ts'
import { Dialog } from './Dialog.tsx'
import { Logo } from './Logo.tsx'

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<[keys: string, action: string]> }> = [
  {
    title: 'Histórico',
    items: [
      ['Ctrl+Z', 'Desfazer'],
      ['Ctrl+Y ou Ctrl+Shift+Z', 'Refazer'],
    ],
  },
  {
    title: 'Arquivo',
    items: [
      ['Ctrl+O', 'Abrir imagem'],
      ['Ctrl+Shift+O', 'Abrir projeto'],
      ['Ctrl+S', 'Salvar projeto'],
      ['Ctrl+Shift+S', 'Salvar projeto como'],
      ['Ctrl+E', 'Exportar imagem'],
      ['Ctrl+V', 'Colar imagem da área de transferência'],
    ],
  },
  {
    title: 'Seleção',
    items: [
      ['Ctrl+A', 'Selecionar tudo'],
      ['Ctrl+D', 'Limpar seleção'],
      ['Ctrl+I', 'Inverter seleção'],
      ['Shift ao arrastar', 'Somar à seleção'],
      ['Alt ao arrastar', 'Subtrair da seleção'],
      ['[ e ]', 'Diminuir e aumentar o pincel'],
    ],
  },
  {
    title: 'Visualização',
    items: [
      ['Ctrl++ e Ctrl+-', 'Aproximar e afastar'],
      ['Ctrl+0', 'Ajustar à tela'],
      ['Ctrl ou Alt + roda do mouse', 'Zoom no ponteiro'],
      ['Roda do mouse', 'Deslocar a imagem'],
      ['Espaço + arrastar', 'Mover a imagem'],
      ['Ctrl+Shift+H', 'Mostrar ou ocultar o histórico'],
      ['Setas', 'Mover a camada ativa (1 px; Shift: 10 px)'],
    ],
  },
  {
    title: 'IA',
    items: [
      ['Ctrl+Enter', 'Gerar a partir do prompt'],
      ['Ctrl+G', 'Gerar imagem do zero'],
      ['Ctrl+,', 'Configurações'],
    ],
  },
  {
    title: 'Ferramentas',
    items: TOOLS.map((tool): [string, string] => [tool.shortcut, tool.label]),
  },
]

export function ShortcutsDialog() {
  return (
    <Dialog title="Atalhos de teclado" onClose={closeDialog} width={680}>
      <div className="shortcut-groups">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl className="shortcut-list">
              {group.items.map(([keys, action]) => (
                <div key={keys}>
                  <dt>{action}</dt>
                  <dd>
                    <kbd>{keys}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  )
}

export function AboutDialog() {
  return (
    <Dialog title="Sobre o AI Studio" onClose={closeDialog} width={420}>
      <div className="about">
        <Logo size={56} />
        <h3>AI Studio</h3>
        <p className="muted">Versão {__APP_VERSION__}</p>
        <p>
          Editor de imagens com IA. Gere imagens a partir de texto, altere a imagem inteira ou apenas a região
          selecionada, usando os modelos de imagem disponíveis na OpenRouter.
        </p>
        <p className="muted">
          A chave da API fica somente no servidor local. Os projetos são salvos automaticamente neste navegador.
        </p>
      </div>
    </Dialog>
  )
}
