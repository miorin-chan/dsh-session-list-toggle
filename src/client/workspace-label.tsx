import type { Context } from '@deepseek-ai/cordis'
import type { WorkspaceSnapshot, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { WorkspaceBrowserProps } from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { type CSSProperties, useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { WORKSPACE_VIEW_KEY } from './ordinary-list-source.js'

const FACTORY = 'dsh-session-list-toggle.flat-workspace'
const TRAILING = 'sidebar.session.row.trailing'
const HOVER = 'sidebar.session.row.hover'
type RowInput = { sessionId: SessionId; surface: 'trailing' | 'hover' }
type LabelProps = RowInput & Pick<WorkspaceBrowserProps, 'useWorkspaces' | 't'>
type NativeRowProps = Omit<LabelProps, 'surface'> & Pick<WorkspaceBrowserProps, 'useStore'>

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotFactoryMap {
    [FACTORY]: { scope: 'root'; props: RowInput; locale: 'workspace' }
  }
}

// @deepseek-ai/dsh-client-ui-workspace 0.3.0-rc.4, src/client/rows/Rows.tsx
// (SessionNodeItem) puts the status and title first. The resting strip and actions
// alternate on desktop, but can both be visible on touch screens.
const SUBTITLE = '[data-dsh-session-workspace="subtitle"]'
const ROW = `[role="treeitem"]:has(> ${SUBTITLE})`
export const WORKSPACE_ROW_STYLE = `
  ${ROW} {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto auto;
    grid-template-rows: 20px 20px;
    align-content: center;
    height: 46px;
  }
  ${ROW} > :first-child {
    grid-row: 1 / -1;
    align-self: start;
  }
  ${ROW} > :nth-child(2) {
    grid-column: 2 / -1;
    margin-inline-end: 0;
  }
  [role="treeitem"] > ${SUBTITLE} {
    grid-area: 2 / 2;
    margin-inline: var(--dsh-sidebar-label-gap) 8px;
    pointer-events: none;
  }
`
// Match the secondary text of the native search results (Rows.module.css, searchResultMeta).
const subtitleStyle: CSSProperties = {
  minInlineSize: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  fontSize: 12, lineHeight: '17px', color: 'var(--dsw-alias-label-tertiary)',
}
const hoverStyle: CSSProperties = {
  fontSize: 12, lineHeight: '16px', color: 'var(--dsw-alias-hovercard-label-secondary)', overflowWrap: 'anywhere',
}

function WorkspaceSubtitle({ name }: { name: string }) {
  // The native trailing strip hides for hover, keyboard focus and open menus. Keep
  // the second line inside the same clickable row but outside that strip.
  const [row, setRow] = useState<HTMLElement | null>(null)
  const bind = useCallback((anchor: HTMLSpanElement | null) => {
    setRow(anchor?.closest<HTMLElement>('[role="treeitem"][data-row-key^="session:"]') ?? null)
  }, [])
  const label = <span data-dsh-session-workspace="subtitle" style={subtitleStyle}><bdi>{name}</bdi></span>
  return <span ref={bind} hidden>{row ? createPortal(label, row) : label}</span>
}

// Index each immutable catalogue once, including when both row surfaces are visible.
function createLookup() {
  const cache = new WeakMap<WorkspaceSnapshot['items'], Map<SessionId, WorkspaceView>>()
  return ({ phase, items }: WorkspaceSnapshot, id: SessionId) => {
    if (phase !== 'ready') return undefined
    let bySession = cache.get(items)
    if (!bySession) {
      bySession = new Map()
      for (const item of items) {
        for (const member of item.sessionIds) {
          if (!bySession.has(member)) bySession.set(member, item)
        }
      }
      cache.set(items, bySession)
    }
    return bySession.get(id) ?? null
  }
}

export function registerWorkspaceLabels(slots: Context['slots']) {
  const lookup = createLookup()
  function WorkspaceLabel({ sessionId, surface, useWorkspaces, t }: LabelProps) {
    const workspace = useWorkspaces(snapshot => lookup(snapshot, sessionId))
    if (workspace === undefined) return null
    // Match dsh-api-workspace-controller 0.3.0-rc.4, src/default-workspace.ts, workspaceDisplayTitle.
    const title = workspace?.title.trim()
    const name = workspace === null ? t('group.ungrouped')
      : title === 'default-workspace' ? t('workspace.defaultName')
      : title || workspace.path.split(/[/\\]/).filter(Boolean).at(-1)
    if (!name) return null
    return surface === 'hover'
      ? <span data-dsh-session-workspace="hover" style={hoverStyle}>{t('field.workspaceName')} · <bdi>{name}</bdi></span>
      : <WorkspaceSubtitle name={name} />
  }

  // The Watched browser owns its flat rows and can request this same component directly.
  slots.registerFactory({ name: FACTORY, scope: 'root', inline: true, locale: 'workspace' }, WorkspaceLabel)
  for (const name of [TRAILING, HOVER] as const) {
    slots.inject(name, () => {
      // ui-workspace 0.3.0-rc.4 registers one root view store on the declaring browser.
      // Share its handle so grouping changes take effect even when storage is unavailable.
      const browser = slots.entries('sidebar.workspaces').find(entry => entry.children?.[name])
      const store = browser?.store
      if (!store || typeof store !== 'object' || store.spec?.persist !== WORKSPACE_VIEW_KEY
        || typeof store.create !== 'function') return () => {}
      return slots.register({ name, id: FACTORY, locale: 'workspace', store }, function RowWorkspace(props: NativeRowProps) {
        const { sessionId, useStore, useWorkspaces, t } = props
        const flat = useStore(view => view.groupBy === 'flat')
        return flat ? <WorkspaceLabel sessionId={sessionId} surface={name === TRAILING ? 'trailing' : 'hover'}
          useWorkspaces={useWorkspaces} t={t} /> : null
      })
    })
  }
}
