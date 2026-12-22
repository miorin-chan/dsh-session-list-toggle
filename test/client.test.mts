import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'

let registration
globalThis.window = { __ModuleLoader__: { load(entry) { registration = entry } } }
await import('../client.js')
delete globalThis.window
const require = createRequire(import.meta.url)
const nativeUi = '@deepseek-ai/dsh-client-ui-primitives'
const imports = new Set()
const plugin = registration.factory(id => {
  imports.add(id)
  // The browser shell, not the plugin's development dependencies, supplies this module.
  return id === nativeUi ? {} : require(id)
})

test('uses the shell component library and no unseeded runtime packages', () => {
  assert.deepEqual(imports, new Set(['react', 'react-dom', 'react/jsx-runtime', nativeUi]))
})

test('the built sidebar control reads shared selection without opening a collapsed or hidden list', t => {
  // Evaluate the slot and its content props only. No DOM, portals or layout effects run in this fixture.
  const react = {
    ...require('react'), useLayoutEffect() {}, useRef: current => ({ current }),
    useSyncExternalStore: (_subscribe, read) => read(),
  }
  const client = registration.factory(id => id === 'react' ? react : id === nativeUi ? {} : require(id))
  const ids = ['main', 'history', 'watched']
  const list = {
    phase: 'ready', ids, projectionsBySession: {},
    byId: Object.fromEntries(ids.map(id => [id, { id, retainedBy: { mainView: Number(id === 'main') } }])),
  }
  const workspace = { phase: 'ready', archivedSessionIds: ['history'], pinnedSessionIds: ['watched'] }
  const snapshot = { archiveFilter: 'default', excludedIds: new Set(['watched']), viewingArchiveId: 'history' }
  const cleanup = []
  const fallbackReads = []
  t.after(() => {
    for (const dispose of cleanup.reverse()) dispose()
    delete globalThis.window
  })
  function render(mode, hidden = false, applyView = undefined) {
    let toggle, view
    globalThis.window = { localStorage: { getItem(key) {
      if (key === 'dsh.session-list-toggle.default-view.v1') return mode
      if (key === 'dsh.session-list-toggle.hide-list.v1') return String(hidden)
      fallbackReads.push(key)
      return null
    }, setItem(key, value) {
      assert.equal(key, 'dsh.session-list-toggle.default-view.v1')
      mode = value
    } } }
    client.apply({
      inject() {}, provide(name, service) { if (name.endsWith('#default-view')) view = service.view }, effect(setup) { cleanup.push(setup()) },
      locale: { register: () => () => {}, getLocale: () => ({ active: 'en' }) },
      slots: {
        inject(_slot, setup) { setup() },
        register({ name }, component) { if (name === 'sidebar.footer.action') toggle = component },
        entriesOfSlot() {
          assert.equal(hidden, false)
          return [{ inject: () => ({ ordinaryListScope: { getSnapshot: () => snapshot, subscribe() {} } }) }]
        },
      },
    })
    const sidebar = () => toggle({
      wide: true, t: key => key, usePanelInfo: select => select({ activePanelId: 'viewer' }),
      useSessions: select => select(list), useSessionStatus: select => select(new Map()), useWorkspaces: select => select(workspace),
    })
    if (applyView) {
      if (!hidden) assert.equal(sidebar().props.mode, mode)
      view.write(applyView)
    }
    const content = sidebar()
    if (hidden) return content
    const [, heading, filter] = react.Children.toArray(content.type(content.props).props.children)
    return { mode: heading.props.mode, count: heading.props.count, attention: filter?.props.visibility.attention }
  }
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
  const client = registration.factory(id => id === 'react' ? react : id === nativeUi ? {}
    : id === 'react-dom' ? { createPortal: (children, container) => ({ children, container }) } : require(id))
  const cleanup = []
  t.after(() => {
    for (const dispose of cleanup.reverse()) dispose()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.CSS
  })
  const focused = []
  globalThis.window = { localStorage: { getItem: () => null, setItem() { assert.fail('A temporary switch must not be saved') } } }
  globalThis.CSS = { escape: value => value }
  globalThis.document = { querySelector: selector => selector.endsWith('[data-dsh-session-list-toggle]')
    ? { focus: () => focused.push(selector) } : null }
  let toggle
  client.apply({
    inject() {}, provide() {}, effect(setup) { cleanup.push(setup()) },
    locale: { register: () => () => {}, getLocale: () => ({ active: 'en' }) },
    slots: {
      inject(_slot, setup) { setup() },
      register({ name }, component) { if (name === 'sidebar.footer.action') toggle = component },
      entriesOfSlot: () => [],
    },
  })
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
  assert.equal(registration.id, '@miorin/dsh-session-list-toggle')
  assert.deepEqual(plugin.inject, ['slots', 'locale'])
  const declaration = JSON.parse(await readFile(new URL('../atlas/settings.json', import.meta.url), 'utf8'))
  const key = `atlas:${registration.id}#default-view`
  const hideKey = `atlas:${registration.id}#hide-list`
  const values = ['all', 'collapsed', 'attention']
  assert.equal(declaration.owner, registration.id)
  assert.equal(declaration.version, 1)
  assert.deepEqual(declaration.preferences, [
    { id: 'view', scope: 'device', values },
    { id: 'hidden', scope: 'device', values: [false, true] },
  ])
  assert.deepEqual(declaration.items.map(item => [item.id, item.control]), [
    ['enabled', 'switch'], ['default-view', 'choice'], ['hide-list', 'choice'],
  ])
  const choice = declaration.items[1]
  const hideChoice = declaration.items[2]
  assert.deepEqual(choice.options.map(({ id, target }) => [id, target]), values.map(view => [view, { view }]))
  assert.deepEqual(hideChoice.options.map(({ id, target }) => [id, target]), [['off', { hidden: false }], ['on', { hidden: true }]])

  const cleanups = []
  const active = new Map()
  const storageListeners = new Set()
  const injectedSlots = []
  const services = []
  const data = new Map()
  globalThis.window = {
    localStorage: {
      getItem(key) { return data.get(key) ?? null },
      setItem(key, value) { data.set(key, value) },
    },
    addEventListener(type, listener) {
      if (type === 'storage') storageListeners.add(listener)
    },
    removeEventListener(type, listener) {
      if (type === 'storage') storageListeners.delete(listener)
    },
  }
  const ctx = {
    provide(name, service) {
      assert.ok(name === key || name === hideKey, name)
      assert.equal(active.has(name), false)
      active.set(name, service)
      cleanups.push(() => active.delete(name))
    },
    inject(deps) { services.push(deps) },
    effect(setup) { cleanups.push(setup()) },
    locale: {
      register(namespace, labels) {
        assert.equal(Object.keys(labels).length, 8)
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
          for (const key of ['defaultView', 'listDefaultView', 'defaultHint', 'hiddenHint', 'all', 'collapsed', 'modeAttention', 'saveFailed']) {
            assert.ok(dictionary[key], key)
          }
          for (const key of ['totalCount', 'retainedCount', 'followUpCount', 'archiveCount']) {
            assert.match(dictionary[key], /\{count\}/)
          }
        }
        active.set('locale', namespace)
        return () => active.delete('locale')
      },
    },
    slots: {
      inject(name, setup) {
        injectedSlots.push(name)
        cleanups.push(setup())
      },
      register(options, component) {
        assert.equal(typeof component, 'function')
        active.set(options.name, options)
        return () => active.delete(options.name)
      },
    },
  }

  function dispose() {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  }
  t.after(() => {
    try { dispose() } finally { delete globalThis.window }
  })
  plugin.apply(ctx)

  assert.equal(active.get('locale'), 'dsh-session-list-toggle')
  assert.deepEqual(services, [['sessionDraftIndicators'], ['miorinWorkspaceArchiveFilter']])
  assert.deepEqual(injectedSlots, ['plugins.bundle.config', 'settings.general.item', 'sidebar.footer.action'])
  assert.deepEqual(active.get('plugins.bundle.config'), {
    name: 'plugins.bundle.config', key: '@miorin/dsh-session-list-toggle', locale: 'dsh-session-list-toggle',
  })
  assert.deepEqual(active.get('settings.general.item'), {
    name: 'settings.general.item', id: 'dsh-session-list-toggle.hide-list', order: 14, locale: 'dsh-session-list-toggle',
  })
  assert.deepEqual(active.get('sidebar.footer.action'), {
    name: 'sidebar.footer.action', id: 'dsh-session-list-toggle', locale: 'dsh-session-list-toggle',
  })
  assert.equal(storageListeners.size, 1)
  const { view, version } = active.get(key)
  const { hidden, version: hideVersion } = active.get(hideKey)
  assert.equal(version, 1)
  assert.equal(hideVersion, 1)
  assert.deepEqual(hidden.read(), { state: 'inherited', value: false })
  hidden.write(true)
  assert.deepEqual(hidden.read(), { state: 'explicit', value: true })
  assert.equal(data.get('dsh.session-list-toggle.hide-list.v1'), 'true')
  assert.deepEqual(view.read(), { state: 'inherited', value: 'attention' })
  const events = []
  view.subscribe(() => events.push(view.read().state))
  view.write('attention')
  data.clear()
  for (const listener of storageListeners) listener({ key: null })
  assert.deepEqual(events, ['explicit', 'inherited'])
  view.write('collapsed')
  const storage = window.localStorage
  Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw Error('Storage denied') } })
  assert.equal(view.read().state, 'unavailable')
  assert.throws(() => view.write('all'), /unavailable/)
  Object.defineProperty(window, 'localStorage', { value: storage })
  dispose()
  assert.equal(active.size, 0)
  assert.equal(storageListeners.size, 0)
  assert.deepEqual(view.read(), { state: 'unavailable', reason: 'inactive' })
  assert.throws(() => view.write('all'), /Inactive/)
  assert.throws(() => view.subscribe(() => {}), /Inactive/)
  plugin.apply(ctx)
  const replacement = active.get(key).view
  assert.notEqual(replacement, view)
  assert.deepEqual(replacement.read(), { state: 'explicit', value: 'collapsed' })
  replacement.write('all')
  assert.deepEqual(events, ['explicit', 'inherited', 'explicit'])
  assert.equal(storageListeners.size, 1)
})

test('uses lightweight row-level empty state aligned to the 34px content rail with subtle hover fill', async () => {
  const bundle = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  assert.doesNotMatch(bundle, /M2\.37067 11\.2497/)
  assert.doesNotMatch(bundle, /--dsw-alias-link/)
  assert.match(bundle, /role:\s*"status"[^}]*"data-dsh-workspace-attention-empty":\s*""|"data-dsh-workspace-attention-empty":\s*""[^}]*role:\s*"status"/)
  assert.match(bundle, /color:\s*var\(--dsw-alias-label-caption\);[\s\S]*?font-size:\s*12px;[\s\S]*?line-height:\s*28px;/)
  assert.match(bundle, /background-color:\s*var\(--dsw-alias-interactive-bg-hover\);[\s\S]*?color:\s*var\(--dsw-alias-label-secondary\);/)
})
