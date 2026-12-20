import type { Context } from '@deepseek-ai/cordis'
import type { StoredEntry } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

export type ArchiveFilter = 'default' | 'show' | 'only'

export interface OrdinaryListScope {
  readonly excludedIds: ReadonlySet<SessionId>
  readonly archiveFilter: ArchiveFilter
  readonly viewingArchiveId: SessionId | null
}

export interface OrdinaryListSource {
  getSnapshot(): OrdinaryListScope | undefined
  subscribe(listener: () => void): () => void
}

const SLOT = 'sidebar.workspaces'

function readSource(entry: StoredEntry | undefined): OrdinaryListSource | undefined {
  try {
    const injected = entry?.inject?.() as { ordinaryListScope?: Partial<OrdinaryListSource> } | undefined
    const source = injected?.ordinaryListScope
    if (typeof source?.getSnapshot === 'function' && typeof source.subscribe === 'function') {
      return source as OrdinaryListSource
    }
  } catch {
    // Other workspace browsers need not expose this optional snapshot.
  }
}

function readScope(value: unknown): OrdinaryListScope | undefined {
  if (typeof value !== 'object' || value === null) return
  const { excludedIds, archiveFilter, viewingArchiveId } = value as Partial<OrdinaryListScope>
  if (archiveFilter !== 'default' && archiveFilter !== 'show' && archiveFilter !== 'only') return
  if (!(excludedIds instanceof Set) || ![...excludedIds].every(id => typeof id === 'string')) return
  // Older browsers only publish the filter and exclusions. Keep both even if the optional target is malformed.
  return {
    excludedIds, archiveFilter,
    viewingArchiveId: typeof viewingArchiveId === 'string' && viewingArchiveId.trim() ? viewingArchiveId : null,
  }
}

/** Only the winning browser can tell which sessions its ordinary rows exclude. */
export function createOrdinaryListSource(slots: Pick<Context['slots'], 'entriesOfSlot' | 'subscribe'>): OrdinaryListSource {
  let entry: StoredEntry | undefined
  let source: OrdinaryListSource | undefined
  let checked: unknown
  let snapshot: OrdinaryListScope | undefined
  const resolve = () => {
    const winner = slots.entriesOfSlot(SLOT)[0]
    if (winner !== entry) {
      entry = winner
      source = readSource(winner)
    }
    return source
  }
  return {
    getSnapshot() {
      const value = resolve()?.getSnapshot()
      if (value !== checked) {
        checked = value
        snapshot = readScope(value)
      }
      return snapshot
    },
    subscribe(listener: () => void) {
      let current = resolve()
      let stopSource = current?.subscribe(listener)
      const stopSlots = slots.subscribe(SLOT, () => {
        const next = resolve()
        if (next === current) return
        stopSource?.()
        current = next
        stopSource = next?.subscribe(listener)
        listener()
      })
      return () => { stopSlots(); stopSource?.() }
    },
  }
}
