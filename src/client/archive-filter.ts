import type { Context } from '@deepseek-ai/cordis'
import {
  ARCHIVE_FILTER_SERVICE, asArchiveFilter, WORKSPACE_VIEW_KEY, type ArchiveFilter,
} from '@miorin/dsh-session-list/scope'

/** Optional read-only service provided by dsh-workspace-title-badge. */
interface FilterSource {
  getSnapshot(): unknown
  subscribe(listener: () => void): () => void
}

function isFilterSource(value: unknown): value is FilterSource {
  return typeof value === 'object' && value !== null
    && 'getSnapshot' in value && typeof value.getSnapshot === 'function'
    && 'subscribe' in value && typeof value.subscribe === 'function'
}

/** Read only while the visible list has no live filter from its browser. */
export function connectArchiveFilter(ctx: Pick<Context, 'inject' | 'effect'>) {
  let previous: string | null | undefined
  let stored: ArchiveFilter = 'default'
  let shared: FilterSource | undefined
  let snapshot: ArchiveFilter = 'default'
  let disposed = false
  const listeners = new Set<() => void>()
  let stop: (() => void) | undefined

  function read(): ArchiveFilter {
    if (shared) return asArchiveFilter(shared.getSnapshot())
    let raw: string | null | undefined
    try { raw = window.localStorage.getItem(WORKSPACE_VIEW_KEY) } catch { /* Storage is unavailable. */ }
    if (raw === previous) return stored
    previous = raw
    try {
      stored = raw == null ? 'default' : asArchiveFilter(JSON.parse(raw)?.archivedFilter)
    } catch {
      stored = 'default'
    }
    return stored
  }

  function sync() {
    if (disposed) return
    const next = read()
    if (snapshot === next) return
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  function bind(source: FilterSource | undefined) {
    stop?.()
    stop = undefined
    shared = source
    if (!listeners.size) return
    if (shared) {
      stop = shared.subscribe(sync)
    } else {
      const timer = window.setInterval(sync, 250)
      stop = () => window.clearInterval(timer)
    }
    sync()
  }

  ctx.inject([ARCHIVE_FILTER_SERVICE], (child: Pick<Context, 'get' | 'effect'>) => {
    const source: unknown = child.get(ARCHIVE_FILTER_SERVICE)
    if (!isFilterSource(source)) return
    child.effect(() => {
      bind(source)
      return () => bind(undefined)
    })
  })
  ctx.effect(() => () => {
    disposed = true
    listeners.clear()
    bind(undefined)
  })

  return {
    getSnapshot: () => disposed || listeners.size ? snapshot : read(),
    subscribe(listener: () => void) {
      if (disposed) return () => {}
      listeners.add(listener)
      if (listeners.size === 1) bind(shared)
      return () => {
        if (listeners.delete(listener) && !listeners.size) bind(shared)
      }
    },
    onStorage(key: string | null) {
      if (!shared && listeners.size && (key === null || key === WORKSPACE_VIEW_KEY)) sync()
    },
  }
}
