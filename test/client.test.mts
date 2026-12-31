import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import {
  assertEightLocaleParity,
  createMemoryStorage,
  createObservableSource,
  createTestContext,
  installDomEnvironment,
  loadClientBundle,
} from '@miorin/dsh-plugin-test-kit'

const BUNDLE_URL = new URL('../client.js', import.meta.url)
const EXPECTED_ID = '@miorin/dsh-session-list-toggle'
const require = createRequire(import.meta.url)
const nativeUi = '@deepseek-ai/dsh-client-ui-primitives'
const loaded = loadClientBundle(BUNDLE_URL, { expectedId: EXPECTED_ID, primitives: {} })
const plugin = loaded.plugin

test('uses the shell component library and no unseeded runtime packages', () => {
  assert.deepEqual(new Set(loaded.requiredModules), new Set(['react', 'react-dom', 'react/jsx-runtime', nativeUi]))
})

test('the built sidebar control reads shared selection without opening a collapsed or hidden list', t => {
  // Evaluate the slot and its content props only. No DOM, portals or layout effects run in this fixture.
  const react = {
    ...require('react'), useLayoutEffect() {}, useRef: current => ({ current }),
    useSyncExternalStore: (_subscribe, read) => read(),
  }
  const client = loadClientBundle(BUNDLE_URL, { expectedId: EXPECTED_ID, react, primitives: {} }).plugin
  const ids = ['main', 'history', 'watched']
  const list = {
    phase: 'ready', ids, projectionsBySession: {},
    byId: Object.fromEntries(ids.map(id => [id, { id, retainedBy: { mainView: Number(id === 'main') } }])),
  }
  const workspace = { phase: 'ready', archivedSessionIds: ['history'], pinnedSessionIds: ['watched'] }
  const snapshotSource = createObservableSource({ archiveFilter: 'default', excludedIds: new Set(['watched']), viewingArchiveId: 'history' })
  const cleanups = []
  const fallbackReads = []
  t.after(() => {
    for (const dispose of cleanups.reverse()) dispose()
    delete globalThis.window
  })
  function render(mode, hidden = false, applyView = undefined) {
    const storage = createMemoryStorage({
      ...(mode === undefined ? {} : { 'dsh.session-list-toggle.default-view.v1': mode }),
      'dsh.session-list-toggle.hide-list.v1': String(hidden),
    })
    globalThis.window = {
      localStorage: {
        getItem(key) {
          if (key === 'dsh.session-list-toggle.default-view.v1' || key === 'dsh.session-list-toggle.hide-list.v1') {
            return storage.getItem(key)
          }
          fallbackReads.push(key)
          return null
        },
        setItem(key, value) {
          assert.equal(key, 'dsh.session-list-toggle.default-view.v1')
          storage.setItem(key, value)
        },
      },
    }
    const ctx = createTestContext({ activeLocale: 'en' })
    const baseSlots = ctx.slots
    const scopedSlots = Object.create(baseSlots)
    scopedSlots.entriesOfSlot = () => {
      assert.equal(hidden, false)
      return [{ inject: () => ({ ordinaryListScope: snapshotSource }) }]
    }
    ctx.provide('slots', scopedSlots)
    cleanups.push(() => {
      ctx.disposeSync()
      ctx.assertClean()
    })
    client.apply(ctx)
    const view = ctx.get('atlas:@miorin/dsh-session-list-toggle#default-view').view
    const toggle = ctx.slots.require('sidebar.footer.action').component
    const sidebar = () => toggle({
      wide: true, t: key => key, usePanelInfo: select => select({ activePanelId: 'viewer' }),
      useSessions: select => select(list), useSessionStatus: select => select(new Map()), useWorkspaces: select => select(workspace),
    })
    if (applyView) {
      if (!hidden) assert.equal(sidebar().props.mode, mode)
      view.applied(applyView)
    }
    const content = sidebar()
    if (hidden) return content
    const [, heading, filter] = react.Children.toArray(content.type(content.props).props.children)
    return { mode: heading.props.mode, count: heading.props.count, attention: filter?.props.visibility.attention }
  }
  assert.deepEqual(render(undefined), { mode: 'all', count: '2', attention: undefined })
  assert.deepEqual(render('all'), { mode: 'all', count: '2', attention: undefined })
  assert.deepEqual(render('attention'), { mode: 'attention', count: '1', attention: ['history'] })
  assert.deepEqual(render('collapsed'), { mode: 'collapsed', count: undefined, attention: undefined })
  assert.equal(render('all', false, 'collapsed').mode, 'collapsed')
  const hidden = render('attention', true, 'all')
  assert.equal(hidden.type, 'style')
  assert.match(hidden.props.children, /data-sidebar-list-area/)
  assert.deepEqual(fallbackReads, [])
})

test('the empty attention view offers every idle session again and hands keyboard focus to the heading', t => {
  // Render the filter and its controls once. Portals and layout effects stay inert.
  const end = {}
  const react = {
    ...require('react'), useLayoutEffect() {}, useEffect() {}, useRef: current => ({ current }),
    useSyncExternalStore: (_subscribe, read) => read(),
    useState: initial => [initial === null ? { list: {}, end, scopes: [] }
      : typeof initial === 'function' ? initial() : initial, () => {}],
  }
  const client = loadClientBundle(BUNDLE_URL, {
    expectedId: EXPECTED_ID,
    react,
    primitives: {},
    modules: { 'react-dom': { createPortal: (children, container) => ({ children, container }) } },
  }).plugin
  const ctx = createTestContext({ activeLocale: 'en' })
  t.after(() => {
    ctx.disposeSync()
    ctx.assertClean()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.CSS
  })
  const focused = []
  globalThis.window = {
    localStorage: {
      getItem: key => key === 'dsh.session-list-toggle.default-view.v1' ? 'attention' : null,
      setItem() { assert.fail('A temporary switch must not be saved') },
    },
  }
  globalThis.CSS = { escape: value => value }
  globalThis.document = { querySelector: selector => selector.endsWith('[data-dsh-session-list-toggle]')
    ? { focus: () => focused.push(selector) } : null }
  client.apply(ctx)
  const toggle = ctx.slots.require('sidebar.footer.action').component
  function render(ids) {
    const list = { phase: 'ready', ids, projectionsBySession: {}, byId: Object.fromEntries(ids.map(id => [id, { id }])) }
    const workspace = { phase: 'ready', archivedSessionIds: [], pinnedSessionIds: [],
      items: [{ workspaceId: 'w', path: '/w', title: 'w', sessionIds: ids }] }
    const content = toggle({
      wide: true, t: key => key, usePanelInfo: select => select({ activePanelId: 'plugins' }),
      useSessions: select => select(list), useSessionStatus: select => select(new Map()), useWorkspaces: select => select(workspace),
    })
    const [, heading, filter] = react.Children.toArray(content.type(content.props).props.children)
    if (filter === undefined) return { mode: heading.props.mode }
    const [style, controls] = filter.type(filter.props).props.children
    const [portal] = controls.type(controls.props).props.children
    assert.equal(portal.container, end)
    const [status, button] = portal.children.props.children
    return { mode: heading.props.mode, css: style.props.children, status, button }
  }

  // Without idle sessions, the note stands alone.
  assert.equal(render([]).button, false)

  const { mode, css, status, button } = render(['idle'])
  assert.equal(mode, 'attention')
  assert.equal(status.props.children, 'empty')
  assert.equal(button.props.children, 'show')
  // Only the grouped layout needs it. The flat layout already ends with “Show more idle conversations”.
  const [, scope] = css.match(/([^,{}]*)> \[data-dsh-workspace-list-end\] > \[data-dsh-workspace-show-all\]\s*\{\s*display:\s*block;/)
  assert.match(scope, /:has\(\[data-row-key\^="workspace:"\]/)
  assert.doesNotMatch(scope, /:not\(:has\(\[data-row-key\^="workspace:"\]/)

  button.props.onClick({ detail: 1 })
  assert.deepEqual(focused, [])
  assert.equal(render(['idle']).mode, 'all')
  button.props.onClick({ detail: 0 })
  assert.equal(focused.length, 1)
})

test('the packaged declaration matches all eight client locales and releases the device service on unload', async t => {
  assert.equal(loaded.id, EXPECTED_ID)
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'configForms'])
  const declaration = JSON.parse(await readFile(new URL('../atlas/settings.json', import.meta.url), 'utf8'))
  const key = `atlas:${loaded.id}#default-view`
  const hideKey = `atlas:${loaded.id}#hide-list`
  const values = ['all', 'collapsed', 'attention']
  assert.equal(declaration.owner, loaded.id)
  assert.equal(declaration.version, 1)
  assert.deepEqual(declaration.preferences, [
    { id: 'view', scope: 'profile', values },
    { id: 'hidden', scope: 'device', values: [false, true] },
  ])
  assert.deepEqual(declaration.items.map(item => [item.id, item.control]), [
    ['enabled', 'switch'], ['default-view', 'choice'], ['hide-list', 'choice'],
  ])
  const choice = declaration.items[1]
  const hideChoice = declaration.items[2]
  assert.deepEqual(choice.options.map(({ id, target }) => [id, target]), values.map(view => [view, { view }]))
  assert.deepEqual(hideChoice.options.map(({ id, target }) => [id, target]), [['off', { hidden: false }], ['on', { hidden: true }]])

  const storageListeners = new Set()
  const injectedSlots = []
  const services = []
  const storage = createMemoryStorage()
  globalThis.window = {
    localStorage: storage,
    addEventListener(type, listener) {
      if (type === 'storage') storageListeners.add(listener)
    },
    removeEventListener(type, listener) {
      if (type === 'storage') storageListeners.delete(listener)
    },
  }
  const ctx = createTestContext()
  const origInject = ctx.inject.bind(ctx)
  ctx.inject = (deps, callback) => {
    services.push(deps)
    return origInject(deps, callback)
  }
  const origProvide = ctx.provide.bind(ctx)
  ctx.provide = (name, service) => {
    assert.ok(name === key || name === hideKey, name)
    origProvide(name, service)
  }
  const origSlotInject = ctx.slots.inject.bind(ctx.slots)
  ctx.slots.inject = (name, setup) => {
    injectedSlots.push(name)
    return origSlotInject(name, setup)
  }

  function dispose() {
    ctx.disposeSync()
    ctx.assertClean()
  }
  t.after(() => {
    try { dispose() } finally { delete globalThis.window }
  })
  plugin.apply(ctx)

  assert.equal(ctx.locale.hasNamespace('dsh-session-list-toggle'), true)
  const labels = ctx.locale.getNamespace('dsh-session-list-toggle')
  assert.ok(labels)
  assertEightLocaleParity(labels)
  for (const [locale, dictionary] of Object.entries(labels)) {
    assert.equal(choice.title[locale], dictionary.listDefaultView)
    assert.deepEqual(choice.options.map(o => o.label[locale]), [dictionary.all, dictionary.collapsed, dictionary.modeAttention])
    assert.equal(hideChoice.title[locale], dictionary.hideList)
    assert.equal(hideChoice.description[locale], dictionary.hideListHint)
    assert.ok(dictionary.expandIdle)
    assert.ok(dictionary.collapseIdle)
    assert.ok(dictionary.settingsSection)
    assert.ok(dictionary.hideList)
    assert.ok(dictionary.hideListHint)
    for (const field of ['defaultView', 'listDefaultView', 'defaultHint', 'hiddenHint', 'all', 'collapsed', 'modeAttention', 'saveFailed']) {
      assert.ok(dictionary[field], field)
    }
    for (const field of ['totalCount', 'retainedCount', 'followUpCount', 'archiveCount']) {
      assert.match(dictionary[field], /\{count\}/)
    }
  }
  assert.deepEqual(services, [['sessionDraftIndicators'], ['miorinWorkspaceArchiveFilter']])
  assert.deepEqual(injectedSlots, ['plugins.bundle.config', 'sidebar.footer.action'])
  assert.equal(typeof ctx.slots.require('plugins.bundle.config').component, 'function')
  assert.deepEqual(ctx.slots.require('plugins.bundle.config').options, {
    name: 'plugins.bundle.config', key: '@miorin/dsh-session-list-toggle', locale: 'dsh-session-list-toggle',
  })
  assert.equal(typeof ctx.slots.require('sidebar.footer.action').component, 'function')
  assert.deepEqual(ctx.slots.require('sidebar.footer.action').options, {
    name: 'sidebar.footer.action', id: 'dsh-session-list-toggle', locale: 'dsh-session-list-toggle',
  })
  assert.equal(storageListeners.size, 1)
  const { view, version } = ctx.get(key)
  const { hidden, version: hideVersion } = ctx.get(hideKey)
  assert.equal(version, 1)
  assert.equal(hideVersion, 1)
  assert.deepEqual(hidden.read(), { state: 'inherited', value: false })
  hidden.write(true)
  assert.deepEqual(hidden.read(), { state: 'explicit', value: true })
  assert.equal(storage.getItem('dsh.session-list-toggle.hide-list.v1'), 'true')
  assert.equal(typeof view.applied, 'function')
  assert.throws(() => view.applied('invalid'), /Invalid list view/)
  view.applied('attention')
  assert.equal(storage.getItem('dsh.session-list-toggle.default-view.v1'), null)
  storage.clear()
  for (const listener of storageListeners) listener({ key: null })
  assert.deepEqual(hidden.read(), { state: 'inherited', value: false })
  dispose()
  assert.equal(storageListeners.size, 0)
  assert.deepEqual(hidden.read(), { state: 'unavailable', reason: 'inactive' })
  assert.equal(ctx.configForms.listenerCount, 0)
  plugin.apply(ctx)
  assert.notEqual(ctx.get(key).view, view)
  assert.equal(storageListeners.size, 1)
})

test('the detail page keeps hiding local while the form loads, rejects writes or becomes read-only', async t => {
  const dom = installDomEnvironment({ fromUrl: import.meta.url })
  const ctx = createTestContext({ activeLocale: 'zh' })
  const ui = loadClientBundle(BUNDLE_URL, { expectedId: EXPECTED_ID })
  const roots = ui.createRootManager()
  t.after(async () => {
    await roots.unmountAllAsync()
    ctx.disposeSync()
    ctx.assertClean()
    dom.restore()
  })
  ui.plugin.apply(ctx)
  const form = ctx.configForms.get('dsh-session-list-toggle')
  const panel = await roots.mountSlotAsync(ctx.slots.require('plugins.bundle.config'), {
    locale: ctx.locale, ownerProps: { view: 'page' },
  })
  const tabs = () => [...panel.container.querySelectorAll('[role=tab]')]
  const selected = () => panel.container.querySelector('[aria-selected=true]')?.textContent
  assert.ok(tabs().every(tab => tab.disabled))
  assert.match(panel.container.textContent, /正在加载设置/)
  await roots.act(async () => { panel.container.querySelector('[role=switch]').click() })
  assert.equal(dom.window.localStorage.getItem('dsh.session-list-toggle.hide-list.v1'), 'true')
  await roots.act(async () => {
    form.publish({ status: 'ready', value: { view: 'collapsed' }, base: { view: 'all' }, user: {}, revision: 2, writable: false })
  })
  assert.equal(selected(), '收起')
  assert.ok(tabs().every(tab => tab.disabled))
  await roots.act(async () => { form.setWritable(true) })
  form.setRejectWrites(true)
  await roots.act(async () => { tabs()[2].click() })
  assert.equal(selected(), '收起')
  assert.equal(panel.container.querySelector('[role=alert]')?.textContent, '未能保存设置。')
  form.setRejectWrites(false)
  await roots.act(async () => { tabs()[2].click() })
  assert.equal(selected(), '需关注')
  assert.deepEqual(form.getSnapshot().user, { view: 'attention' })
  assert.ok(!panel.container.querySelector('[role=alert]'))
})

test('uses lightweight row-level empty state aligned to the 34px content rail with subtle hover fill', async () => {
  const bundle = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  assert.doesNotMatch(bundle, /M2\.37067 11\.2497/)
  assert.doesNotMatch(bundle, /--dsw-alias-link/)
  assert.match(bundle, /role:\s*"status"[^}]*"data-dsh-workspace-attention-empty":\s*""|"data-dsh-workspace-attention-empty":\s*""[^}]*role:\s*"status"/)
  assert.match(bundle, /color:\s*var\(--dsw-alias-label-caption\);[\s\S]*?font-size:\s*12px;[\s\S]*?line-height:\s*28px;/)
  assert.match(bundle, /background-color:\s*var\(--dsw-alias-interactive-bg-hover\);[\s\S]*?color:\s*var\(--dsw-alias-label-secondary\);/)
})
