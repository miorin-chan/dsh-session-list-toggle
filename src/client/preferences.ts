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

/** The page starts in the saved view. Only a heading click changes the current view. */
export function createListPreferences(storage: StorageLike | undefined) {
  function readDefaultView(): Mode {
    try {
      const value = storage?.getItem(DEFAULT_VIEW_STORAGE_KEY)
      return isListView(value) ? value : 'attention'
    } catch {
      return 'attention'
    }
  }

  let hidden = readListFlag(storage, HIDE_LIST_STORAGE_KEY)
  let defaultView = readDefaultView()
  let current = defaultView
  const listeners = new Set<() => void>()

  function publish(nextHidden: boolean, nextDefault: Mode, nextCurrent: Mode): void {
    if (nextHidden === hidden && nextDefault === defaultView && nextCurrent === current) return
    hidden = nextHidden
    defaultView = nextDefault
    current = nextCurrent
    for (const listener of [...listeners]) listener()
  }

  return {
    isHidden: () => hidden,
    defaultView: () => defaultView,
    currentView: () => current,
    cycle() { publish(hidden, defaultView, NEXT_LIST_VIEW[current]) },
    nextView: () => NEXT_LIST_VIEW[current],
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setHidden(next: boolean): boolean {
      const persisted = writeListFlag(storage, HIDE_LIST_STORAGE_KEY, next)
      // Hiding a visible list still works for this page if storage is blocked.
      publish(next, defaultView, current)
      return persisted
    },
    saveDefaultView(next: Mode): boolean {
      if (!storage || !isListView(next)) return false
      try { storage.setItem(DEFAULT_VIEW_STORAGE_KEY, next) } catch { return false }
      publish(hidden, next, current)
      return true
    },
    sync(key: string | null) {
      publish(
        key === null || key === HIDE_LIST_STORAGE_KEY ? readListFlag(storage, HIDE_LIST_STORAGE_KEY) : hidden,
        key === null || key === DEFAULT_VIEW_STORAGE_KEY ? readDefaultView() : defaultView,
        current,
      )
    },
  }
}

export type ListPreferences = ReturnType<typeof createListPreferences>
