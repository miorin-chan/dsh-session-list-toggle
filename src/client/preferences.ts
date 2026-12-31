import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import { createProfilePreferences } from '@miorin/dsh-client-preferences/profile'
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

export function createListPreferences(storage: StorageLike | undefined, form: ConfigForm<{ view: Mode }>) {
  const listeners = new Set<() => void>()
  const profile = createProfilePreferences<{ view: ListView }>(form, {
    view: {
      defaultValue: 'all',
      validate: isListView,
      readLegacy() {
        const value = storage?.getItem(DEFAULT_VIEW_STORAGE_KEY)
        return isListView(value) ? value : undefined
      },
      clearLegacy(value) {
        if (storage?.getItem(DEFAULT_VIEW_STORAGE_KEY) === value) storage.removeItem?.(DEFAULT_VIEW_STORAGE_KEY)
      },
    },
  })
  let awaitingDefault = !profile.isReady()
  let disposed = false
  const hidden = createAtlasStoredPreference<boolean>({
    key: HIDE_LIST_STORAGE_KEY,
    defaultValue: false,
    validate: (value): value is boolean => typeof value === 'boolean',
    label: 'hide-list',
    // Hiding a visible list still works for this page if storage is blocked.
    storage: storage ?? null,
    onWriteFailure: 'temporary',
  })

  let current = profile.getSnapshot().view
  function select(view: Mode) {
    awaitingDefault = false
    if (current === view) return
    current = view
    notifyPreferenceListeners(listeners)
  }
  profile.subscribe(() => {
    if (awaitingDefault && profile.isReady()) select(profile.getSnapshot().view)
  })
  hidden.subscribe(() => notifyPreferenceListeners(listeners))

  return {
    form,
    profile,
    isHidden: hidden.getSnapshot,
    currentView: () => current,
    cycle() { select(NEXT_LIST_VIEW[current]) },
    nextView: () => NEXT_LIST_VIEW[current],
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setHidden: hidden.set,
    view: {
      applied(value: unknown) {
        if (!isListView(value)) throw new TypeError('Invalid list view')
        if (!disposed) select(value)
      },
    },
    hidden: hidden.accessor,
    dispose() {
      disposed = true
      profile.dispose()
      hidden.dispose()
      listeners.clear()
    },
    sync: hidden.sync,
  }
}

export type ListPreferences = ReturnType<typeof createListPreferences>
