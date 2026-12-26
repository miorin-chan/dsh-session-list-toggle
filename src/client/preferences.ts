import {
  createAtlasStoredPreference,
  notifyPreferenceListeners,
  type PreferenceStorageLike,
} from '@miorin/dsh-client-preferences'
import {
  LIST_PREFERENCE_KEYS, NEXT_LIST_VIEW, isListView, type ListView,
} from '@miorin/dsh-session-list/preferences'

export const HIDE_LIST_STORAGE_KEY = LIST_PREFERENCE_KEYS.hide
export const DEFAULT_VIEW_STORAGE_KEY = 'dsh.session-list-toggle.default-view.v1'

export type Mode = ListView

export type StorageLike = PreferenceStorageLike

export function createListPreferences(storage: StorageLike | undefined) {
  const persistentStorage = storage ?? null
  const listeners = new Set<() => void>()
  let current: Mode = 'attention'

  const emitUi = () => {
    const nextHidden = hidden.getSnapshot()
    const nextDefaultView = view.getSnapshot()
    if (nextHidden === lastHidden && nextDefaultView === lastDefaultView && current === lastCurrent) return
    lastHidden = nextHidden
    lastDefaultView = nextDefaultView
    lastCurrent = current
    notifyPreferenceListeners(listeners)
  }

  const view = createAtlasStoredPreference<Mode>({
    key: DEFAULT_VIEW_STORAGE_KEY,
    defaultValue: 'attention',
    validate: isListView,
    label: 'view',
    storage: persistentStorage,
    onWriteFailure: 'keep',
    onAtlasCommit: after => {
      const previous = current
      current = after.value
      // When defaultView stays unchanged, publish() will not fire uiListeners; notify here once.
      if (current !== previous && view.getSnapshot() === after.value) emitUi()
    },
  })
  const hidden = createAtlasStoredPreference<boolean>({
    key: HIDE_LIST_STORAGE_KEY,
    defaultValue: false,
    validate: (value): value is boolean => typeof value === 'boolean',
    label: 'hide-list',
    // Hiding a visible list still works for this page if storage is blocked.
    storage: persistentStorage,
    onWriteFailure: 'temporary',
  })

  current = view.getSnapshot()
  let lastHidden = hidden.getSnapshot()
  let lastDefaultView = view.getSnapshot()
  let lastCurrent = current

  view.subscribe(emitUi)
  hidden.subscribe(emitUi)

  return {
    isHidden: hidden.getSnapshot,
    defaultView: view.getSnapshot,
    currentView: () => current,
    cycle() {
      current = NEXT_LIST_VIEW[current]
      emitUi()
    },
    nextView: () => NEXT_LIST_VIEW[current],
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setHidden: hidden.set,
    saveDefaultView: view.set,
    view: view.accessor,
    hidden: hidden.accessor,
    dispose() {
      view.dispose()
      hidden.dispose()
    },
    sync(key: string | null) {
      view.sync(key)
      hidden.sync(key)
    },
  }
}

export type ListPreferences = ReturnType<typeof createListPreferences>
