import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { attentionReason } from '@miorin/dsh-session-list/attention'
import { hasSessionRow, mainRowId } from '@miorin/dsh-session-list/catalog'
import type { ArchiveFilter, LocalRowScope, OrdinaryListScope } from '@miorin/dsh-session-list/scope'
import type { IdlePages } from './idle-page.js'
import type { Mode } from './preferences.js'

/** Derive catalog membership and the single selected row before grouping, paging or attention filtering. */
export function ordinarySessions(
  list: SessionListState,
  archivedIds: WorkspaceSnapshot['archivedSessionIds'],
  { archiveFilter, excludedIds, viewingArchiveId, viewingOriginalId }: OrdinaryListScope,
  panelActive = false,
) {
  const main = mainRowId(list)
  const archived = new Set(archivedIds)
  const ids: SessionId[] = []
  let selectedMain: SessionId | undefined
  let selectedArchive: SessionId | undefined
  for (const id of list.ids) {
    const session = list.byId[id]
    if (session?.id !== id || !hasSessionRow(session) || excludedIds.has(id) || (session.blank && id !== main)) continue
    const isArchived = archived.has(id)
    // Viewing an archive replaces selection only. The underlying main row still owns the New Session exception.
    if (isArchived && !session.blank && id === viewingArchiveId) selectedArchive = id
    else if (archiveFilter !== 'show' && isArchived !== (archiveFilter === 'only')) continue
    if (id === viewingOriginalId || (!panelActive && id === main)) selectedMain = id
    ids.push(id)
  }
  return { ids, current: selectedArchive ?? selectedMain }
}

export function sessionVisibility(
  list: SessionListState,
  statuses: SessionStatusSnapshot,
  { archivedSessionIds, pinnedSessionIds }: Pick<WorkspaceSnapshot, 'archivedSessionIds' | 'pinnedSessionIds'>,
  ids: readonly SessionId[],
  { current, drafts, localRows = [] }: { current?: SessionId; drafts?: ReadonlySet<string>; localRows?: readonly LocalRowScope[] } = {},
) {
  const archived = new Set(archivedSessionIds)
  const context = { list, statuses, current, drafts, pinned: new Set(pinnedSessionIds) }
  const attention: string[] = []
  const idle: string[] = []
  let followUp = 0
  for (const id of ids) {
    const session = list.byId[id]
    if (session === undefined) continue
    const reason = attentionReason(id, context, archived.has(id))
    if (reason === 'activity') followUp++
    if (reason) attention.push(id)
    else if (!session.blank) idle.push(id)
  }
  // The winning browser classifies local rows. Only native ids may index Session services above.
  for (const row of localRows) {
    if (row.activity) followUp++
    if (row.activity || row.selected) attention.push(row.id)
    else idle.push(row.id)
  }
  return { attention, idle, followUp }
}

export function listHeadingCount(
  mode: Mode,
  ready: boolean,
  filter: ArchiveFilter,
  ids: readonly SessionId[],
  visibility: ReturnType<typeof sessionVisibility> | undefined,
  localCount = 0,
) {
  if (!ready) return undefined
  if (mode === 'collapsed') {
    return filter !== 'only' && visibility && visibility.followUp > 0
      ? { key: 'followUpCount' as const, value: visibility.followUp }
      : undefined
  }
  if (filter === 'only') return { key: 'archiveCount' as const, value: ids.length }
  if (mode === 'all') return { key: 'totalCount' as const, value: ids.length + localCount }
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
  localRows: readonly LocalRowScope[] = [],
) {
  const pending = new Set(attention)
  const looseIdle = new Set(idle)
  const activeSessionsByGroup = new Map<string, string[]>()
  const idleGroups = new Map<string, ReadonlySet<string>>()
  const localByGroup = new Map<string, string[]>()
  for (const { group, id } of localRows) {
    const members = localByGroup.get(group)
    if (members) members.push(id)
    else localByGroup.set(group, [id])
  }
  for (const item of items) {
    const local = localByGroup.get(item.workspaceId)
    const members = local ? [...item.sessionIds, ...local] : item.sessionIds
    const groupIdle = members.filter(id => looseIdle.delete(id))
    if (groupIdle.length > 0) idleGroups.set(item.workspaceId, new Set(groupIdle))
    const active = members.filter(id => pending.delete(id))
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
