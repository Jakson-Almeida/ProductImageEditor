import { describe, expect, it } from 'vitest'
import {
  canRedo,
  canUndo,
  currentEntry,
  emptyHistory,
  HISTORY_LIMIT,
  jumpHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './history.ts'

function historyOf(...entries: string[]): HistoryState<string> {
  return entries.reduce((state, entry) => pushHistory(state, entry).state, emptyHistory<string>())
}

describe('histórico de edições', () => {
  it('começa vazio, sem nada para desfazer ou refazer', () => {
    const state = emptyHistory<string>()
    expect(state).toEqual({ entries: [], index: -1 })
    expect(currentEntry(state)).toBeUndefined()
    expect(canUndo(state)).toBe(false)
    expect(canRedo(state)).toBe(false)
  })

  it('cada novo estado vira o atual', () => {
    const state = historyOf('a', 'b', 'c')
    expect(state.entries).toEqual(['a', 'b', 'c'])
    expect(currentEntry(state)).toBe('c')
    expect(canUndo(state)).toBe(true)
    expect(canRedo(state)).toBe(false)
  })

  it('desfaz e refaz um passo por vez', () => {
    const undone = undoHistory(historyOf('a', 'b', 'c'))
    expect(currentEntry(undone)).toBe('b')
    expect(canRedo(undone)).toBe(true)
    expect(currentEntry(redoHistory(undone))).toBe('c')
  })

  it('não passa do primeiro nem do último estado', () => {
    const first = undoHistory(undoHistory(historyOf('a', 'b')))
    expect(first.index).toBe(0)
    expect(undoHistory(first)).toBe(first)

    const last = historyOf('a', 'b')
    expect(redoHistory(last)).toBe(last)
  })

  it('não deixa desfazer o único estado (a imagem inicial permanece)', () => {
    const single = historyOf('a')
    expect(canUndo(single)).toBe(false)
    expect(undoHistory(single)).toBe(single)
  })

  it('um novo estado depois de desfazer descarta os estados refazíveis', () => {
    const undone = undoHistory(undoHistory(historyOf('a', 'b', 'c')))
    const { state, dropped } = pushHistory(undone, 'd')
    expect(state.entries).toEqual(['a', 'd'])
    expect(state.index).toBe(1)
    expect(dropped).toEqual(['b', 'c'])
    expect(canRedo(state)).toBe(false)
  })

  it('passando do limite, descarta os estados mais antigos', () => {
    let state = emptyHistory<number>()
    const dropped: number[] = []
    for (let i = 0; i < HISTORY_LIMIT + 3; i++) {
      const result = pushHistory(state, i)
      state = result.state
      dropped.push(...result.dropped)
    }
    expect(state.entries).toHaveLength(HISTORY_LIMIT)
    expect(state.entries[0]).toBe(3)
    expect(currentEntry(state)).toBe(HISTORY_LIMIT + 2)
    expect(state.index).toBe(HISTORY_LIMIT - 1)
    expect(dropped).toEqual([0, 1, 2])
  })

  it('aceita um limite personalizado', () => {
    const { state, dropped } = pushHistory(historyOf('a', 'b'), 'c', 2)
    expect(state.entries).toEqual(['b', 'c'])
    expect(dropped).toEqual(['a'])
  })

  it('pula direto para um estado e ignora posições inválidas', () => {
    const state = historyOf('a', 'b', 'c')
    expect(currentEntry(jumpHistory(state, 0))).toBe('a')
    expect(jumpHistory(state, 2)).toBe(state)
    expect(jumpHistory(state, -1)).toBe(state)
    expect(jumpHistory(state, 3)).toBe(state)
    expect(jumpHistory(state, 1.5)).toBe(state)
  })

  it('não altera o estado recebido', () => {
    const state = historyOf('a', 'b')
    const snapshot = structuredClone(state)
    pushHistory(state, 'c')
    undoHistory(state)
    expect(state).toEqual(snapshot)
  })
})
