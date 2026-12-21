import {
  LIST_PREFERENCE_KEYS, NEXT_LIST_VIEW, isListView, readListFlag, writeListFlag, type ListView,
} from '@miorin/dsh-session-list/preferences'

export const HIDE_LIST_STORAGE_KEY = LIST_PREFERENCE_KEYS.hide
export const DEFAULT_VIEW_STORAGE_KEY = 'dsh.session-list-toggle.default-view.v1'

export type Mode = ListView

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

type SavedView =
  | { state: 'explicit', value: Mode }
  | { state: 'inherited', value: 'attention' }
  | { state: 'unavailable', reason: 'storage' | 'invalid' | 'inactive' }

// Only the local UI can fall back to the default when storage is unreadable.
function displayed(view: SavedView): Mode {
  return view.state === 'unavailable' ? 'attention' : view.value
}

export function createListPreferences(storage: StorageLike | undefined) {
  function readDefaultView(): SavedView {
    try {
      const value = storage?.getItem(DEFAULT_VIEW_STORAGE_KEY)
      if (value === null) return { state: 'inherited', value: 'attention' }
      if (isListView(value)) return { state: 'explicit', value }
      return { state: 'unavailable', reason: value === undefined ? 'storage' : 'invalid' }
    } catch {
      return { state: 'unavailable', reason: 'storage' }
    }
  }

  let hidden = readListFlag(storage, HIDE_LIST_STORAGE_KEY)
  let saved = readDefaultView()
  let current = displayed(saved)
  let active = true
  const listeners = new Set<() => void>()
  const viewListeners = new Set<() => void>()

  function publish(nextHidden: boolean, nextSaved: SavedView, nextCurrent: Mode): void {
    const displayChanged = displayed(nextSaved) !== displayed(saved)
    const savedChanged = nextSaved.state !== saved.state || displayChanged
      || (saved.state === 'unavailable' && nextSaved.state === 'unavailable' && nextSaved.reason !== saved.reason)
    const uiChanged = nextHidden !== hidden || displayChanged || nextCurrent !== current
    hidden = nextHidden
    saved = nextSaved
    current = nextCurrent
    if (uiChanged) for (const listener of [...listeners]) listener()
    if (savedChanged) for (const notify of [...viewListeners]) {
      if (!viewListeners.has(notify)) continue
      try { notify() } catch { /* A detached consumer cannot cancel a confirmed save. */ }
    }
  }

  function persist(next: Mode): boolean {
    if (!storage) return false
    try { storage.setItem(DEFAULT_VIEW_STORAGE_KEY, next) } catch { return false }
    return true
  }

  return {
    isHidden: () => hidden,
    defaultView: () => displayed(saved),
    currentView: () => current,
    cycle() { publish(hidden, saved, NEXT_LIST_VIEW[current]) },
    nextView: () => NEXT_LIST_VIEW[current],
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setHidden(next: boolean): boolean {
      const persisted = writeListFlag(storage, HIDE_LIST_STORAGE_KEY, next)
      // Hiding a visible list still works for this page if storage is blocked.
      publish(next, saved, current)
      return persisted
    },
    saveDefaultView(next: Mode): boolean {
      if (!isListView(next) || !persist(next)) return false
      publish(hidden, { state: 'explicit', value: next }, current)
      return true
    },
    view: {
      read(): SavedView {
        return active ? readDefaultView() : { state: 'unavailable', reason: 'inactive' }
      },
      write(next: Mode): void {
        if (!active) throw Error('Inactive view')
        if (!isListView(next)) throw Error('Invalid view')
        const before = readDefaultView()
        if (before.state === 'unavailable') throw Error('View unavailable')
        if (before.state !== 'explicit' || before.value !== next) {
          if (!persist(next)) throw Error('View write failed')
        }
        const after = readDefaultView()
        if (!active || after.state !== 'explicit' || after.value !== next) throw Error('View write unverified')
        publish(hidden, after, next)
      },
      subscribe(notify: () => void) {
        if (!active) throw Error('Inactive view')
        viewListeners.add(notify)
        return () => { viewListeners.delete(notify) }
      },
    },
    dispose() {
      active = false
      viewListeners.clear()
    },
    sync(key: string | null) {
      publish(
        key === null || key === HIDE_LIST_STORAGE_KEY ? readListFlag(storage, HIDE_LIST_STORAGE_KEY) : hidden,
        key === null || key === DEFAULT_VIEW_STORAGE_KEY ? readDefaultView() : saved,
        current,
      )
    },
  }
}

export type ListPreferences = ReturnType<typeof createListPreferences>
