/** Histórico linear de estados com desfazer/refazer. `index` é -1 quando está vazio. */
export interface HistoryState<T> {
  entries: T[]
  index: number
}

export const HISTORY_LIMIT = 50

export function emptyHistory<T>(): HistoryState<T> {
  return { entries: [], index: -1 }
}

export function currentEntry<T>(state: HistoryState<T>): T | undefined {
  return state.entries[state.index]
}

export function canUndo<T>(state: HistoryState<T>): boolean {
  return state.index > 0
}

export function canRedo<T>(state: HistoryState<T>): boolean {
  return state.index < state.entries.length - 1
}

/**
 * Adiciona um estado depois do atual. Os estados "refazíveis" são descartados e,
 * passando do limite, os mais antigos também.
 */
export function pushHistory<T>(
  state: HistoryState<T>,
  entry: T,
  limit = HISTORY_LIMIT,
): { state: HistoryState<T>; dropped: T[] } {
  const kept = state.entries.slice(0, state.index + 1)
  const dropped = state.entries.slice(state.index + 1)
  kept.push(entry)
  const overflow = Math.max(0, kept.length - limit)
  if (overflow > 0) dropped.push(...kept.splice(0, overflow))
  return { state: { entries: kept, index: kept.length - 1 }, dropped }
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  return canUndo(state) ? { ...state, index: state.index - 1 } : state
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  return canRedo(state) ? { ...state, index: state.index + 1 } : state
}

export function jumpHistory<T>(state: HistoryState<T>, index: number): HistoryState<T> {
  if (!Number.isInteger(index) || index < 0 || index >= state.entries.length || index === state.index) return state
  return { ...state, index }
}
