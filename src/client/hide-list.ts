export const HIDE_LIST_STORAGE_KEY = 'dsh.session-list-toggle.hide-list.v1'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Client-local preference hiding the ordinary workspace and session list in the expanded sidebar. */
export function createHideListPreference(storage: StorageLike | undefined) {
  function read(): boolean {
    try {
      return storage?.getItem(HIDE_LIST_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  }

  let enabled = read()
  const listeners = new Set<() => void>()

  function publish(next: boolean): void {
    if (next === enabled) return
    enabled = next
    for (const listener of [...listeners]) listener()
  }

  return {
    getSnapshot: () => enabled,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setEnabled(next: boolean): boolean {
      let persisted = true
      try {
        storage?.setItem(HIDE_LIST_STORAGE_KEY, String(next))
      } catch {
        persisted = false
      }
      publish(next)
      return persisted
    },
    sync() {
      publish(read())
    },
  }
}

export type HideListPreference = ReturnType<typeof createHideListPreference>
