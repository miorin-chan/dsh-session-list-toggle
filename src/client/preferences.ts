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

type Saved<T> =
  | { state: 'explicit', value: T }
  | { state: 'inherited', value: T }
  | { state: 'unavailable', reason: 'storage' | 'invalid' | 'inactive' }

function sameSaved<T>(a: Saved<T>, b: Saved<T>): boolean {
  if (a.state !== b.state) return false
  return a.state === 'unavailable' ? b.state === 'unavailable' && a.reason === b.reason : b.state !== 'unavailable' && a.value === b.value
}

// Only the local UI can fall back to the default when storage is unreadable.
function displayed(view: Saved<Mode>): Mode {
  return view.state === 'unavailable' ? 'attention' : view.value
}

export function createListPreferences(storage: StorageLike | undefined) {
  function readStored<T>(key: string, fallback: T, parse: (raw: string) => T | undefined): Saved<T> {
    try {
      const raw = storage?.getItem(key)
      if (raw === null) return { state: 'inherited', value: fallback }
      if (raw === undefined) return { state: 'unavailable', reason: 'storage' }
      const parsed = parse(raw)
      return parsed !== undefined ? { state: 'explicit', value: parsed } : { state: 'unavailable', reason: 'invalid' }
    } catch {
      return { state: 'unavailable', reason: 'storage' }
    }
  }
  const readDefaultView = () => readStored<Mode>(DEFAULT_VIEW_STORAGE_KEY, 'attention', v => isListView(v) ? v : undefined)
  const readSavedHidden = () => readStored<boolean>(HIDE_LIST_STORAGE_KEY, false, v => v === 'true' ? true : v === 'false' ? false : undefined)

  let hidden = readListFlag(storage, HIDE_LIST_STORAGE_KEY)
  let savedHidden = readSavedHidden()
  let saved = readDefaultView()
  let current = displayed(saved)
  let active = true
  const listeners = new Set<() => void>()
  const viewListeners = new Set<() => void>()
  const hiddenListeners = new Set<() => void>()

  function notifySet(set: Set<() => void>) {
    for (const notify of [...set]) {
      if (!set.has(notify)) continue
      try { notify() } catch { /* A detached consumer cannot cancel a confirmed save. */ }
    }
  }

  function publish(nextHidden: boolean, nextSavedHidden: Saved<boolean>, nextSaved: Saved<Mode>, nextCurrent: Mode): void {
    const viewChanged = !sameSaved(nextSaved, saved)
    const hiddenChanged = !sameSaved(nextSavedHidden, savedHidden)
    const uiChanged = nextHidden !== hidden || displayed(nextSaved) !== displayed(saved) || nextCurrent !== current
    hidden = nextHidden
    savedHidden = nextSavedHidden
    saved = nextSaved
    current = nextCurrent
    if (uiChanged) for (const listener of [...listeners]) listener()
    if (viewChanged) notifySet(viewListeners)
    if (hiddenChanged) notifySet(hiddenListeners)
  }

  function persist(key: string, raw: string): boolean {
    if (!storage) return false
    try { storage.setItem(key, raw) } catch { return false }
    return true
  }

  function accessor<T>(
    label: string, key: string, valid: (v: unknown) => v is T, read: () => Saved<T>,
    set: Set<() => void>, commit: (after: Saved<T> & { state: 'explicit' }) => void,
  ) {
    return {
      read(): Saved<T> { return active ? read() : { state: 'unavailable', reason: 'inactive' } },
      write(next: T): void {
        if (!active) throw Error(`Inactive ${label}`)
        if (!valid(next)) throw Error(`Invalid ${label}`)
        const before = read()
        if (before.state === 'unavailable') throw Error(`${label} unavailable`)
        if (before.state !== 'explicit' || before.value !== next) {
          if (!persist(key, String(next))) throw Error(`${label} write failed`)
        }
        const after = read()
        if (!active || after.state !== 'explicit' || after.value !== next) throw Error(`${label} write unverified`)
        commit(after)
      },
      subscribe(notify: () => void) {
        if (!active) throw Error(`Inactive ${label}`)
        set.add(notify)
        return () => { set.delete(notify) }
      },
    }
  }

  return {
    isHidden: () => hidden,
    defaultView: () => displayed(saved),
    currentView: () => current,
    cycle() { publish(hidden, savedHidden, saved, NEXT_LIST_VIEW[current]) },
    nextView: () => NEXT_LIST_VIEW[current],
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setHidden(next: boolean): boolean {
      const persisted = writeListFlag(storage, HIDE_LIST_STORAGE_KEY, next)
      // Hiding a visible list still works for this page if storage is blocked.
      publish(next, persisted ? readSavedHidden() : savedHidden, saved, current)
      return persisted
    },
    saveDefaultView(next: Mode): boolean {
      if (!isListView(next) || !persist(DEFAULT_VIEW_STORAGE_KEY, next)) return false
      publish(hidden, savedHidden, { state: 'explicit', value: next }, current)
      return true
    },
    view: accessor('view', DEFAULT_VIEW_STORAGE_KEY, isListView, readDefaultView, viewListeners,
      after => publish(hidden, savedHidden, after, after.value)),
    hidden: accessor('hide-list', HIDE_LIST_STORAGE_KEY, (v): v is boolean => typeof v === 'boolean', readSavedHidden, hiddenListeners,
      after => publish(after.value, after, saved, current)),
    dispose() {
      active = false
      viewListeners.clear()
      hiddenListeners.clear()
    },
    sync(key: string | null) {
      const touchHidden = key === null || key === HIDE_LIST_STORAGE_KEY
      publish(
        touchHidden ? readListFlag(storage, HIDE_LIST_STORAGE_KEY) : hidden,
        touchHidden ? readSavedHidden() : savedHidden,
        key === null || key === DEFAULT_VIEW_STORAGE_KEY ? readDefaultView() : saved,
        current,
      )
    },
  }
}

export type ListPreferences = ReturnType<typeof createListPreferences>
