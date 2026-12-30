// List-mode chevron geometry and toggle styling adapted from DeepSeek Harness 0.2.2-rc.5.
// Copyright (c) 2026 DeepSeek. MIT License, see ../../THIRD-PARTY-NOTICES.md.
import { useState, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { PanelInfo, UsePanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { UseSessionStatus } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { SnapshotSelectorHook, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { UseSessions } from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  provideAtlasPreferences,
  resolveLocalStorage,
  watchStorageKeys,
} from '@miorin/dsh-client-preferences'
import { withKnobsLabels } from '@miorin/dsh-plugin-knobs-ui'
import { connectDrafts } from '@miorin/dsh-session-list/drafts'
import { WORKSPACE_VIEW_KEY, createOrdinaryListSource, type LocalRowScope } from '@miorin/dsh-session-list/scope'
import { listHeadingCount, ordinarySessions, sessionVisibility, workspaceVisibility } from './attention.js'
import { connectArchiveFilter } from './archive-filter.js'
import { DEFAULT_VIEW_STORAGE_KEY, HIDE_LIST_STORAGE_KEY, createListPreferences, type Mode } from './preferences.js'
import { IdleControls } from './idle-control.js'
import { updateIdlePages } from './idle-page.js'
import type { IdlePages } from './idle-page.js'
import { useListMotion } from './list-motion.js'
import { ATTENTION_LIST, BROWSING_LIST, HEADER_STYLE, HEADING_BUTTON, HIDDEN_LIST_STYLE, LIST, ListHeading, SCROLLPORT } from './header.js'
import { GeneralSettings, PACKAGE_NAME, PluginDetailSettings } from './settings.js'

const NS = 'dsh-session-list-toggle'
const LABELS = withKnobsLabels({
  en: { modeAll: 'All sessions', modeCollapsed: 'List collapsed', modeAttention: 'Needs attention',
    hide: 'Collapse session list', attention: 'Show the current session, pinned sessions, and sessions needing attention', show: 'Show full session list', empty: 'No pinned sessions or sessions needing attention', loading: 'Loading sessions…',
    expandIdle: 'Show more idle conversations', collapseIdle: 'Show fewer idle conversations',
    totalCount: 'Total sessions: {count}', retainedCount: 'Sessions kept in view: {count}',
    followUpCount: 'Sessions with activity or drafts: {count}', archiveCount: 'Archived sessions: {count}',
    settingsSection: 'Session list', hideList: 'Hide session list',
    defaultView: 'Default view', listDefaultView: 'Default session list view', all: 'All', collapsed: 'Collapsed',
    defaultHint: 'Takes effect the next time you open or reload the page.',
    hiddenHint: 'The session list stays hidden until you turn off “Hide session list”.',
    hideListHint: 'Hide the workspace and session list in the expanded sidebar. Watched sessions, collapsed-rail actions, and sidebar search remain available.' },
  zh: { modeAll: '全部会话', modeCollapsed: '列表已收起', modeAttention: '需关注',
    hide: '收起会话列表', attention: '显示当前、置顶和需关注的会话', show: '显示全部会话', empty: '没有置顶或需关注的会话', loading: '正在加载会话…',
    expandIdle: '显示更多空闲会话', collapseIdle: '收起空闲会话',
    totalCount: '共 {count} 条会话', retainedCount: '保留 {count} 条会话',
    followUpCount: '{count} 条会话有活动或草稿', archiveCount: '{count} 条已归档会话',
    settingsSection: '会话列表', hideList: '隐藏会话列表',
    defaultView: '默认视图', listDefaultView: '会话列表默认视图', all: '全部', collapsed: '收起',
    defaultHint: '下次打开或刷新页面时生效。',
    hiddenHint: '关闭「隐藏会话列表」后才能看到列表。',
    hideListHint: '隐藏左侧栏的「工作区」或「会话」标题和列表。常驻会话、收起态图标与快捷键搜索仍可使用。' },
  ja: { modeAll: 'すべてのセッション', modeCollapsed: '一覧は折りたたまれています', modeAttention: '要確認',
    hide: 'セッション一覧を折りたたむ', attention: '現在のセッション、ピン留め済み、要確認のセッションを表示', show: 'すべてのセッションを表示', empty: 'ピン留め済みや要確認のセッションはありません', loading: '読み込み中…',
    expandIdle: '待機中の会話をさらに表示', collapseIdle: '待機中の会話を非表示',
    totalCount: '全セッション：{count}件', retainedCount: '絞り込み対象：{count}件',
    followUpCount: '活動または下書きのあるセッション：{count}件', archiveCount: 'アーカイブ済み：{count}件',
    settingsSection: 'セッション一覧', hideList: 'セッション一覧を非表示',
    defaultView: '既定の表示', listDefaultView: 'セッション一覧の既定の表示', all: 'すべて', collapsed: '折りたたみ',
    defaultHint: '次にページを開くか再読み込みしたときに反映されます。',
    hiddenHint: '一覧を見るには「セッション一覧を非表示」をオフにしてください。',
    hideListHint: '展開したサイドバーのワークスペースとセッション一覧を非表示にします。常駐セッション、折りたたみ時のアイコン、検索ショートカットは引き続き利用できます。' },
  de: { modeAll: 'Alle Sitzungen', modeCollapsed: 'Liste eingeklappt', modeAttention: 'Handlungsbedarf',
    hide: 'Sitzungsliste einklappen', attention: 'Die aktuelle Sitzung, angeheftete Sitzungen und Sitzungen mit Handlungsbedarf anzeigen', show: 'Alle Sitzungen anzeigen', empty: 'Keine angehefteten Sitzungen oder Sitzungen mit Handlungsbedarf', loading: 'Sitzungen werden geladen…',
    expandIdle: 'Weitere inaktive Unterhaltungen anzeigen', collapseIdle: 'Inaktive Unterhaltungen ausblenden',
    totalCount: 'Sitzungen insgesamt: {count}', retainedCount: 'Sitzungen in der Auswahl: {count}',
    followUpCount: 'Sitzungen mit Aktivität oder Entwürfen: {count}', archiveCount: 'Archivierte Sitzungen: {count}',
    settingsSection: 'Sitzungsliste', hideList: 'Sitzungsliste ausblenden',
    defaultView: 'Standardansicht', listDefaultView: 'Standardansicht der Sitzungsliste', all: 'Alle', collapsed: 'Eingeklappt',
    defaultHint: 'Gilt, wenn Sie die Seite das nächste Mal öffnen oder neu laden.',
    hiddenHint: 'Die Liste bleibt ausgeblendet, bis Sie „Sitzungsliste ausblenden“ deaktivieren.',
    hideListHint: 'Blendet die Arbeitsbereichs- und Sitzungsliste in der ausgeklappten Seitenleiste aus. Überwachte Sitzungen, Symbole der eingeklappten Leiste und die Suche bleiben verfügbar.' },
  es: { modeAll: 'Todas las sesiones', modeCollapsed: 'Lista contraída', modeAttention: 'Requieren atención',
    hide: 'Contraer la lista de sesiones', attention: 'Mostrar la sesión actual, las fijadas y las que requieren atención', show: 'Mostrar todas las sesiones', empty: 'No hay sesiones fijadas ni sesiones que requieran atención', loading: 'Cargando sesiones…',
    expandIdle: 'Mostrar más conversaciones inactivas', collapseIdle: 'Ocultar conversaciones inactivas',
    totalCount: 'Total de sesiones: {count}', retainedCount: 'Sesiones en la selección: {count}',
    followUpCount: 'Sesiones con actividad o borradores: {count}', archiveCount: 'Sesiones archivadas: {count}',
    settingsSection: 'Lista de sesiones', hideList: 'Ocultar lista de sesiones',
    defaultView: 'Vista predeterminada', listDefaultView: 'Vista predeterminada de la lista de sesiones', all: 'Todas', collapsed: 'Contraída',
    defaultHint: 'Se aplicará la próxima vez que abra o recargue la página.',
    hiddenHint: 'Para ver la lista, desactive «Ocultar lista de sesiones».',
    hideListHint: 'Oculta la lista de espacios de trabajo y sesiones en la barra lateral expandida. Las sesiones vigiladas, los iconos de la barra contraída y la búsqueda siguen disponibles.' },
  fr: { modeAll: 'Toutes les sessions', modeCollapsed: 'Liste repliée', modeAttention: 'À suivre',
    hide: 'Replier la liste des sessions', attention: 'Afficher la session en cours, les sessions épinglées et celles à suivre', show: 'Afficher toutes les sessions', empty: 'Aucune session épinglée ou à suivre', loading: 'Chargement des sessions…',
    expandIdle: 'Afficher plus de conversations inactives', collapseIdle: 'Masquer les conversations inactives',
    totalCount: 'Total des sessions : {count}', retainedCount: 'Sessions dans la sélection : {count}',
    followUpCount: 'Sessions avec une activité ou un brouillon : {count}', archiveCount: 'Sessions archivées : {count}',
    settingsSection: 'Liste des sessions', hideList: 'Masquer la liste des sessions',
    defaultView: 'Vue par défaut', listDefaultView: 'Vue par défaut de la liste des sessions', all: 'Toutes', collapsed: 'Repliée',
    defaultHint: 'S’applique à la prochaine ouverture ou actualisation de la page.',
    hiddenHint: 'Pour voir la liste, désactivez « Masquer la liste des sessions ».',
    hideListHint: 'Masque la liste des espaces de travail et des sessions dans la barre latérale déployée. Les sessions suivies, les icônes de la barre repliée et la recherche restent disponibles.' },
  pt: { modeAll: 'Todas as sessões', modeCollapsed: 'Lista recolhida', modeAttention: 'Exigem atenção',
    hide: 'Recolher a lista de sessões', attention: 'Mostrar a sessão atual, as sessões fixadas e as que exigem atenção', show: 'Mostrar todas as sessões', empty: 'Não há sessões fixadas nem sessões que exijam atenção', loading: 'Carregando sessões…',
    expandIdle: 'Mostrar mais conversas inativas', collapseIdle: 'Ocultar conversas inativas',
    totalCount: 'Total de sessões: {count}', retainedCount: 'Sessões na seleção: {count}',
    followUpCount: 'Sessões com atividade ou rascunho: {count}', archiveCount: 'Sessões arquivadas: {count}',
    settingsSection: 'Lista de sessões', hideList: 'Ocultar lista de sessões',
    defaultView: 'Visualização padrão', listDefaultView: 'Visualização padrão da lista de sessões', all: 'Todas', collapsed: 'Recolhida',
    defaultHint: 'Entra em vigor na próxima vez que você abrir ou recarregar a página.',
    hiddenHint: 'Para ver a lista, desative “Ocultar lista de sessões”.',
    hideListHint: 'Oculta a lista de espaços de trabalho e sessões na barra lateral expandida. As sessões acompanhadas, os ícones da barra recolhida e a pesquisa continuam disponíveis.' },
  ru: { modeAll: 'Все сеансы', modeCollapsed: 'Список свёрнут', modeAttention: 'Требуют внимания',
    hide: 'Свернуть список сеансов', attention: 'Показать текущий сеанс, закреплённые сеансы и сеансы, требующие внимания', show: 'Показать все сеансы', empty: 'Нет закреплённых сеансов или сеансов, требующих внимания', loading: 'Загрузка сеансов…',
    expandIdle: 'Показать больше неактивных диалогов', collapseIdle: 'Скрыть неактивные диалоги',
    totalCount: 'Всего сеансов: {count}', retainedCount: 'Сеансов в выборке: {count}',
    followUpCount: 'Сеансов с активностью или черновиками: {count}', archiveCount: 'Архивных сеансов: {count}',
    settingsSection: 'Список сеансов', hideList: 'Скрыть список сеансов',
    defaultView: 'Вид по умолчанию', listDefaultView: 'Вид списка сеансов по умолчанию', all: 'Все', collapsed: 'Свёрнут',
    defaultHint: 'Вступит в силу при следующем открытии или обновлении страницы.',
    hiddenHint: 'Чтобы увидеть список, отключите «Скрыть список сеансов».',
    hideListHint: 'Скрывает список рабочих областей и сеансов в развёрнутой боковой панели. Отслеживаемые сеансы, значки свёрнутой панели и поиск остаются доступны.' },
} as const)

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    [NS]: keyof typeof LABELS.en
  }
}

const SESSION_ROW = '[data-row-key^="session:"]'
const LIST_END = '[data-dsh-workspace-list-end]'
const IDLE_BUTTON = '[data-dsh-workspace-idle-toggle]'
const IDLE_GROUP = '[data-dsh-workspace-idle-group]'
const ATTENTION_EMPTY = '[data-dsh-workspace-attention-empty]'
const SHOW_ALL = '[data-dsh-workspace-show-all]'

const nextLabel = { all: 'hide', collapsed: 'attention', attention: 'show' } as const
const modeLabel = { all: 'modeAll', collapsed: 'modeCollapsed', attention: 'modeAttention' } as const

interface AttentionProps {
  usePanelInfo: UsePanelInfo
  useSessions: UseSessions
  useSessionStatus: UseSessionStatus
  useWorkspaces: SnapshotSelectorHook<WorkspaceSnapshot>
  t: TranslateNS<typeof NS>
  draftSource: ReturnType<typeof connectDrafts>
}

function AttentionFilter({ list, workspace, visibility, t, archivedOnly, localRows, onShowAll }: {
  list: SessionListState
  workspace: WorkspaceSnapshot
  localRows?: readonly LocalRowScope[]
  visibility: ReturnType<typeof sessionVisibility>
  t: TranslateNS<typeof NS>
  archivedOnly: boolean
  onShowAll: () => void
}) {
  const [shown, setShown] = useState<IdlePages>(() => new Map())
  // The explicit native archive view owns its contents and empty-state action.
  if (archivedOnly) return null
  const { attention, idle } = visibility
  const idleIds = new Set<string>(idle)
  const { activeSessionsByGroup, idleGroups, keptGroups, groupedIds } = workspaceVisibility(
    workspace.items, attention, idle, shown, localRows,
  )
  const flatIds = [...attention, ...(shown.get(null) ?? []).filter(id => idleIds.has(id))]
  const activeWorkspaces = workspace.items.filter(item => keptGroups.has(item.workspaceId))
  const row = (key: string) => `[data-row-key="${CSS.escape(key)}"]`
  const groupRows = [...keptGroups].map(key => row(`workspace:${key}`))
  const groupedRows = groupedIds.map(id => row(`session:${id}`))
  const flatRows = flatIds.map(id => row(`session:${id}`))
  const keep = [...groupedRows, ...groupRows].join(', ') || ':not(*)'
  const scope = ATTENTION_LIST
  const nativeWorkspaceRow = '[data-row-key^="workspace:"]:not([aria-hidden="true"] *)'
  const grouped = `${scope}:has(${nativeWorkspaceRow})`
  const flat = `${scope}:not(:has(${nativeWorkspaceRow}))`
  // Native child headings disappear under folded ancestors. A filesystem ancestor
  // is only a fallback when the matching child heading is absent from the list.
  const ancestorSelectors = (path: string) => workspace.items.filter(candidate => candidate.path !== path && (
    path.startsWith(candidate.path.replace(/\/+$/, '') + '/') ||
    path.startsWith(candidate.path.replace(/\\+$/, '') + '\\')
  )).map(candidate => row(`workspace:${candidate.workspaceId}`))
  const hiddenDescendants = activeWorkspaces.flatMap(item => {
    const ancestors = ancestorSelectors(item.path)
    if (ancestors.length === 0) return []
    return [{ anchor: row(`workspace:${item.workspaceId}`), ancestors }]
  })
  const ancestorRows = hiddenDescendants.flatMap(item => item.ancestors)
  const emptyScope = (layout: string, rows: readonly string[]) =>
    `${layout}:not(:has(${rows.join(', ') || ':not(*)'}))`
  const emptyGrouped = emptyScope(grouped, [...groupedRows, ...groupRows, ...ancestorRows])
  const emptyFlat = emptyScope(flat, flatRows)
  const overflowRules = [...activeSessionsByGroup].map(([key, active], index) => {
    const allRendered = active.map(id => `:has(${row(`session:${id}`)})`).join('')
    const overflow = row(`overflow:${key}`)
    return `
      div:has(> ${overflow})${allRendered} { --dsh-session-list-complete: ${index}; }
      @container style(--dsh-session-list-complete: ${index}) {
        ${overflow}[aria-expanded="false"] { display: none !important; }
      }`
  }).join('')
  const activeOverflow = [...activeSessionsByGroup.keys()].map(key => row(`overflow:${key}`)).join(', ') || ':not(*)'
  const group = 'div:has(> [data-row-key^="workspace:"], > span > [data-row-key^="workspace:"])'
  const idleRows = idle.map(id => row(`session:${id}`)).join(', ') || ':not(*)'
  const flatIdle = `${flat}:has(${idleRows}):has(> ${LIST_END} > ${IDLE_BUTTON})`
  const withTail = `:is(${flatIdle}, ${emptyGrouped}, ${emptyFlat})`
  // A `:has()` left of a combinator makes any change under it restyle every element the rule could reach: here, all
  // native rows. The list and its groups therefore only record what they contain, and pass it down as inherited
  // properties. `!important` stands in for the priority that the long selectors had over the native row styles.
  return <>
    <style>{`
      ${scope} { --dsh-session-list-attention: 1; }
      ${grouped} { --dsh-session-list-layout: grouped; }
      ${flat} { --dsh-session-list-layout: flat; }
      ${withTail} { --dsh-session-list-tail: 1; }
      @container style(--dsh-session-list-layout: grouped) {
        ${SESSION_ROW}:not(:is(${groupedRows.join(', ') || ':not(*)'})) { display: none !important; }
      }
      @container style(--dsh-session-list-layout: flat) {
        ${SESSION_ROW}:not(:is(${flatRows.join(', ') || ':not(*)'})) { display: none !important; }
      }
      @container style(--dsh-session-list-attention: 1) {
        ${group}:not(:has(${keep})),
        [data-row-key="empty"],
        [data-row-key^="overflow:"]:not(:is(${activeOverflow})) { display: none !important; }
        ${overflowRules}
      }
      ${hiddenDescendants.map(({ anchor, ancestors }, index) => `
        ${scope}:not(:has(${anchor})) { --dsh-session-list-folded-${index}: 1; }
        @container style(--dsh-session-list-folded-${index}: 1) {
          ${group}:has(:is(${ancestors.join(', ')})) { display: block !important; }
        }
      `).join('')}
      ${LIST_END}, ${IDLE_GROUP}, ${IDLE_BUTTON}, ${SHOW_ALL}, ${ATTENTION_EMPTY} { display: none; }
      ${scope} > ${LIST_END} { display: block; }
      /* The flat control or empty note sits outside the native tree, so move its fade clearance. */
      @container style(--dsh-session-list-tail: 1) { [role="tree"] { padding-bottom: 0 !important; } }
      ${withTail} > ${LIST_END} { padding-bottom: 16px; }
      ${flatIdle} > ${LIST_END} > ${IDLE_BUTTON},
      ${grouped} ${IDLE_GROUP}:has(> ${IDLE_BUTTON}),
      ${grouped} ${IDLE_GROUP} > ${IDLE_BUTTON},
      ${emptyGrouped} > ${LIST_END} > ${SHOW_ALL} { display: block; }
      ${emptyGrouped} ${ATTENTION_EMPTY},
      ${emptyFlat} ${ATTENTION_EMPTY} {
        display: block;
        box-sizing: border-box;
        height: 28px;
        padding-inline: calc(var(--dsh-sidebar-row-padding) + 16px + var(--dsh-sidebar-label-gap)) var(--dsh-sidebar-row-padding);
        color: var(--dsw-alias-label-caption);
        font-size: 12px;
        line-height: 28px;
        text-align: start;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      /* WorkspaceBrowser.module.css .sessionOverflowButton (DSH ui-workspace 0.2.2-rc.5),
         with hover inset matching .sessionRow in Rows.module.css. */
      :is(${IDLE_BUTTON}, ${SHOW_ALL}) {
        box-sizing: border-box;
        width: 100%;
        height: 28px;
        padding-block: 0;
        padding-inline: calc(var(--dsh-sidebar-row-padding) + 16px + var(--dsh-sidebar-label-gap) + var(--dsh-workspace-indent, 0px) - var(--dsh-sidebar-paint-inset, 3px)) calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset, 3px));
        border-block: 0;
        border-inline: var(--dsh-sidebar-paint-inset, 3px) solid transparent;
        border-radius: var(--dsw-radius-sm);
        background: transparent;
        background-clip: padding-box;
        color: var(--dsw-alias-label-tertiary);
        font-size: 12px;
        line-height: 28px;
        text-align: start;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
      }
      :is(${IDLE_BUTTON}, ${SHOW_ALL}):focus-visible {
        outline: var(--dsw-focus-ring-width, 1px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
        outline-offset: -2px;
      }
      @media (hover: hover) {
        :is(${IDLE_BUTTON}, ${SHOW_ALL}):hover {
          background-color: var(--dsw-alias-interactive-bg-hover);
          color: var(--dsw-alias-label-secondary);
        }
      }
    `}</style>
    <IdleControls
      listSelector={LIST}
      scrollportSelector={SCROLLPORT}
      browsingSelector={BROWSING_LIST}
      headingSelector={HEADING_BUTTON}
      idle={idleIds}
      idleGroups={idleGroups}
      shown={shown}
      onChange={(key, selection) => setShown(previous => updateIdlePages(previous, key, selection))}
      moreLabel={t('expandIdle')}
      collapseLabel={t('collapseIdle')}
      loadingLabel={t('loading')}
      emptyLabel={t(list.phase === 'pending' ? 'loading' : 'empty')}
      showAllLabel={t('show')}
      onShowAll={onShowAll}
    />
  </>
}

const skipFallback = () => () => {}
const noExclusions: ReadonlySet<SessionId> = new Set()

function ListContent({ mode, onCycle, locale, t, usePanelInfo, useSessions, useSessionStatus, useWorkspaces, draftSource, ordinaryListSource, archiveFilter }: AttentionProps & {
  mode: Mode
  onCycle: () => void
  locale: string
  ordinaryListSource: ReturnType<typeof createOrdinaryListSource>
  archiveFilter: ReturnType<typeof connectArchiveFilter>
}) {
  const list = useSessions((value: SessionListState) => value)
  const workspace: WorkspaceSnapshot = useWorkspaces((value: WorkspaceSnapshot) => value)
  const statuses = useSessionStatus(value => value)
  const drafts = useSyncExternalStore(draftSource.subscribe, draftSource.getSnapshot)
  const ordinaryScope = useSyncExternalStore(ordinaryListSource.subscribe, ordinaryListSource.getSnapshot)
  const panelActive = usePanelInfo((info: PanelInfo) => info.activePanelId !== null)
  const filter = useSyncExternalStore(
    ordinaryScope ? skipFallback : archiveFilter.subscribe,
    () => ordinaryScope?.archiveFilter ?? archiveFilter.getSnapshot(),
  )
  const archivedOnly = filter === 'only'
  const ready = list.phase === 'ready' && workspace.phase === 'ready'
  const scope = ordinaryScope ?? { archiveFilter: filter, excludedIds: noExclusions, viewingArchiveId: null }
  const { ids: ordinaryIds, current } = ordinarySessions(list, workspace.archivedSessionIds, scope, panelActive)
  const localRows = ordinaryScope?.localRows
  const visibility = !archivedOnly && (mode === 'attention' || mode === 'collapsed')
    ? sessionVisibility(list, statuses, workspace, ordinaryIds, { current, drafts, localRows })
    : undefined
  const metric = listHeadingCount(mode, ready, filter, ordinaryIds, visibility, localRows?.length)
  const count = metric?.value.toLocaleString(locale)
  return <>
    <style>{HEADER_STYLE}</style>
    <ListHeading wide mode={mode} label={t(nextLabel[mode])} current={t(modeLabel[mode])} onCycle={onCycle}
      count={count} countDescription={metric && t(metric.key, { count })} />
    {mode === 'attention' && !archivedOnly && visibility && <AttentionFilter {...{ list, workspace, visibility, t, archivedOnly, localRows }} onShowAll={onCycle} />}
  </>
}

export const inject = ['slots', 'locale'] satisfies (keyof Context)[]
type PluginContext = Pick<Context, (typeof inject)[number] | 'effect' | 'provide' | 'inject'>

export function apply(owner: Context): void {
  const ctx: PluginContext = owner
  const preferences = createListPreferences(resolveLocalStorage())
  ctx.effect(() => preferences.dispose)
  provideAtlasPreferences(ctx, PACKAGE_NAME, 'default-view', { view: preferences.view })
  provideAtlasPreferences(ctx, PACKAGE_NAME, 'hide-list', { hidden: preferences.hidden })
  const draftSource = connectDrafts(owner)
  const ordinaryListSource = createOrdinaryListSource(ctx.slots)
  const archiveFilter = connectArchiveFilter(ctx)
  ctx.effect(() => ctx.locale.register(NS, LABELS))
  ctx.effect(() => watchStorageKeys(
    [HIDE_LIST_STORAGE_KEY, DEFAULT_VIEW_STORAGE_KEY, WORKSPACE_VIEW_KEY],
    key => {
      preferences.sync(key)
      archiveFilter.onStorage(key)
    },
  ))
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config', key: PACKAGE_NAME, locale: NS,
  }, function BundleSettings({ view, t }) {
    return <PluginDetailSettings view={view} preferences={preferences} t={t} />
  }))
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item', id: `${NS}.hide-list`, order: 14, locale: NS,
  }, function GeneralSetting({ t }) {
    return <GeneralSettings preferences={preferences} t={t} />
  }))
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: NS, locale: NS,
  }, function ListToggle({ t, wide, usePanelInfo, useSessions, useSessionStatus, useWorkspaces }) {
    const mode = useSyncExternalStore(preferences.subscribe, preferences.currentView)
    const hidden = useSyncExternalStore(preferences.subscribe, preferences.isHidden)
    const prepareMotion = useListMotion(mode, wide && !hidden, BROWSING_LIST, SCROLLPORT)
    if (!wide) return null
    if (hidden) return <style>{HIDDEN_LIST_STYLE}</style>
    return <ListContent {...{ mode, t, usePanelInfo, useSessions, useSessionStatus, useWorkspaces, draftSource, ordinaryListSource, archiveFilter }}
      locale={ctx.locale.getLocale().active} onCycle={() => {
        prepareMotion(preferences.nextView())
        preferences.cycle()
      }} />
  }))
}
