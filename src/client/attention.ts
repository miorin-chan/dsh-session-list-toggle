import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { IdlePages } from './idle-page.js'
import type { ArchiveFilter, OrdinaryListScope } from './ordinary-list-source.js'
import type { Mode } from './preferences.js'

// Match @deepseek-ai/dsh-client-ui-workspace 0.3.0-rc.4, src/client/tree.ts, currentRowSessionId and sessionVisible.
function hasOwnRow(session: SessionSummary) {
  return session.origin !== 'subagent' && session.origin !== 'side'
}

function mainRowId(list: SessionListState): SessionId | undefined {
  let row = Object.values<SessionSummary>(list.byId).find(session => (session.retainedBy.mainView ?? 0) > 0)
  const seen = new Set<SessionId>()
  while (row && !hasOwnRow(row)) {
    if (row.parentId === undefined || seen.has(row.id)) return
    seen.add(row.id)
    row = list.byId[row.parentId]
  }
  return row?.id
}

/** Derive catalog membership and the single selected row before grouping, paging or attention filtering. */
export function ordinarySessions(
  list: SessionListState,
  archivedIds: WorkspaceSnapshot['archivedSessionIds'],
  { archiveFilter, excludedIds, viewingArchiveId }: OrdinaryListScope,
  panelActive = false,
) {
  const main = mainRowId(list)
  const archived = new Set(archivedIds)
  const ids: SessionId[] = []
  let selectedMain: SessionId | undefined
  let selectedArchive: SessionId | undefined
  for (const id of list.ids) {
    const session = list.byId[id]
    if (session?.id !== id || !hasOwnRow(session) || excludedIds.has(id) || (session.blank && id !== main)) continue
    const isArchived = archived.has(id)
    // Viewing an archive replaces selection only. The underlying main row still owns the New Session exception.
    if (isArchived && !session.blank && id === viewingArchiveId) selectedArchive = id
    else if (archiveFilter !== 'show' && isArchived !== (archiveFilter === 'only')) continue
    if (!panelActive && id === main) selectedMain = id
    ids.push(id)
  }
  return { ids, current: selectedArchive ?? selectedMain }
}

export function sessionVisibility(
  list: SessionListState,
  statuses: SessionStatusSnapshot,
  { archivedSessionIds, pinnedSessionIds }: Pick<WorkspaceSnapshot, 'archivedSessionIds' | 'pinnedSessionIds'>,
  ids: readonly SessionId[],
  { current, drafts }: { current?: SessionId; drafts?: ReadonlySet<string> } = {},
) {
  const archived = new Set(archivedSessionIds)
  const pinned = new Set(pinnedSessionIds)
  const attention: SessionId[] = []
  const idle: SessionId[] = []
  let followUp = 0
  for (const id of ids) {
    const session = list.byId[id]
    if (session === undefined) continue
    const isArchived = archived.has(id)
    const status = statuses.get(id)
    const pending = status?.pendingInteraction?.kind
    const hasActivity = !isArchived && (
      drafts?.has(id) || pending === 'approval' || pending === 'plan-review' || pending === 'question'
      || (status?.running ?? session.running) || status?.completionUnread
      || list.projectionsBySession[id]?.values.subagentCatalog?.some(
        child => statuses.get(child.id)?.running ?? list.byId[child.id]?.running ?? false,
      )
    )
    if (hasActivity) followUp++
    if (hasActivity || id === current || (!isArchived && pinned.has(id))) attention.push(id)
    else if (!session.blank) idle.push(id)
  }
  return { attention, idle, followUp }
}

export function listHeadingCount(
  mode: Mode,
  ready: boolean,
  filter: ArchiveFilter,
  ids: readonly SessionId[],
  visibility: ReturnType<typeof sessionVisibility> | undefined,
) {
  if (!ready) return undefined
  if (mode === 'collapsed') {
    return filter !== 'only' && visibility && visibility.followUp > 0
      ? { key: 'followUpCount' as const, value: visibility.followUp }
      : undefined
  }
  if (filter === 'only') return { key: 'archiveCount' as const, value: ids.length }
  if (mode === 'all') return { key: 'totalCount' as const, value: ids.length }
  if (visibility === undefined) return undefined
  return visibility.attention.length > 0
    ? { key: 'retainedCount' as const, value: visibility.attention.length }
    : undefined
}

export function workspaceVisibility(
  items: WorkspaceSnapshot['items'],
  attention: readonly string[],
  idle: readonly string[],
  shown: IdlePages,
) {
  const pending = new Set(attention)
  const looseIdle = new Set(idle)
  const activeSessionsByGroup = new Map<string, string[]>()
  const idleGroups = new Map<string, ReadonlySet<string>>()
  for (const item of items) {
    const groupIdle = item.sessionIds.filter(id => looseIdle.delete(id))
    if (groupIdle.length > 0) idleGroups.set(item.workspaceId, new Set(groupIdle))
    const active = item.sessionIds.filter(id => pending.delete(id))
    if (active.length > 0) activeSessionsByGroup.set(item.workspaceId, active)
  }
  if (pending.size > 0) activeSessionsByGroup.set('', [...pending]) // Native Ungrouped key.
  if (looseIdle.size > 0) idleGroups.set('', looseIdle)
  const keptGroups = new Set(activeSessionsByGroup.keys())
  const groupedIds = [...attention]
  for (const [key, candidates] of idleGroups) {
    if (key !== '' && !shown.has(key)) continue
    keptGroups.add(key)
    groupedIds.push(...(shown.get(key) ?? []).filter(id => candidates.has(id)))
  }
  return { activeSessionsByGroup, idleGroups, keptGroups, groupedIds }
}
