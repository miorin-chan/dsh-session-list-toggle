export const HIDE_LIST_STORAGE_KEY = 'dsh.session-list-toggle.hide-list.v1'
export const DEFAULT_VIEW_STORAGE_KEY = 'dsh.session-list-toggle.default-view.v1'

const nextMode = { all: 'collapsed', collapsed: 'attention', attention: 'all' } as const
export type Mode = keyof typeof nextMode

function isMode(value: unknown): value is Mode {
  return typeof value === 'string' && Object.hasOwn(nextMode, value)
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** The page starts in the saved view. Only a heading click changes the current view. */
export function createListPreferences(storage: StorageLike | undefined) {
  function read(key: string) {
    try {
      return storage?.getItem(key)
    } catch {
      return undefined
    }
  }

  function readDefaultView(): Mode {
    const value = read(DEFAULT_VIEW_STORAGE_KEY)
    return isMode(value) ? value : 'attention'
  }

  function save(key: string, value: string): boolean {
    if (!storage) return false
    try {
      storage.setItem(key, value)
      return true
    } catch {
      return false
    }
  }

  let hidden = read(HIDE_LIST_STORAGE_KEY) === 'true'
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
    cycle() { publish(hidden, defaultView, nextMode[current]) },
    nextView: () => nextMode[current],
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setHidden(next: boolean): boolean {
      const persisted = save(HIDE_LIST_STORAGE_KEY, String(next))
      // Hiding a visible list still works for this page if storage is blocked.
      publish(next, defaultView, current)
      return persisted
    },
    saveDefaultView(next: Mode): boolean {
      if (!isMode(next) || !save(DEFAULT_VIEW_STORAGE_KEY, next)) return false
      publish(hidden, next, current)
      return true
    },
    sync(key: string | null) {
      publish(
        key === null || key === HIDE_LIST_STORAGE_KEY ? read(HIDE_LIST_STORAGE_KEY) === 'true' : hidden,
        key === null || key === DEFAULT_VIEW_STORAGE_KEY ? readDefaultView() : defaultView,
        current,
      )
    },
  }
}

export type ListPreferences = ReturnType<typeof createListPreferences>
