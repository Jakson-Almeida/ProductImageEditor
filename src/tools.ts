import { Brush, Eraser, Hand, Lasso, Search, SquareDashed, type LucideIcon } from 'lucide-react'
import type { Tool } from './types/editor.ts'

export interface ToolDefinition {
  id: Tool
  label: string
  /** Tecla que ativa a ferramenta. */
  shortcut: string
  icon: LucideIcon
  hint: string
  /** Começa um novo grupo na barra, com um separador acima. */
  group?: boolean
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'rect',
    label: 'Seleção retangular',
    shortcut: 'M',
    icon: SquareDashed,
    hint: 'Arraste para selecionar. Shift soma, Alt subtrai.',
  },
  {
    id: 'lasso',
    label: 'Laço',
    shortcut: 'L',
    icon: Lasso,
    hint: 'Desenhe o contorno da área. Shift soma, Alt subtrai.',
  },
  {
    id: 'brush',
    label: 'Pincel de seleção',
    shortcut: 'B',
    icon: Brush,
    hint: 'Pinte a área que a IA deve alterar.',
  },
  {
    id: 'eraser',
    label: 'Borracha de seleção',
    shortcut: 'E',
    icon: Eraser,
    hint: 'Apague partes da seleção.',
  },
  {
    id: 'hand',
    label: 'Mão',
    shortcut: 'H',
    icon: Hand,
    hint: 'Arraste para mover a imagem.',
    group: true,
  },
  {
    id: 'zoom',
    label: 'Zoom',
    shortcut: 'Z',
    icon: Search,
    hint: 'Clique para aproximar. Alt + clique afasta.',
  },
]
