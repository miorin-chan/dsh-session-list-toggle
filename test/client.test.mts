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
  function render(mode, hidden = false) {
    let toggle
    globalThis.window = { localStorage: { getItem(key) {
      if (key === 'dsh.session-list-toggle.default-view.v1') return mode
      if (key === 'dsh.session-list-toggle.hide-list.v1') return String(hidden)
      fallbackReads.push(key)
      return null
    } } }
    client.apply({
      inject() {}, effect(setup) { cleanup.push(setup()) },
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
    const content = toggle({
      wide: true, t: key => key, usePanelInfo: select => select({ activePanelId: 'viewer' }),
      useSessions: select => select(list), useSessionStatus: select => select(new Map()), useWorkspaces: select => select(workspace),
    })
    if (hidden) return content
    const [, heading, filter] = react.Children.toArray(content.type(content.props).props.children)
    return { mode: heading.props.mode, count: heading.props.count, attention: filter?.props.visibility.attention }
  }
  assert.deepEqual(render('all'), { mode: 'all', count: '2', attention: undefined })
  assert.deepEqual(render('attention'), { mode: 'attention', count: '1', attention: ['history'] })
  assert.deepEqual(render('collapsed'), { mode: 'collapsed', count: undefined, attention: undefined })
  const hidden = render('attention', true)
  assert.equal(hidden.type, 'style')
  assert.match(hidden.props.children, /data-sidebar-list-area/)
  assert.deepEqual(fallbackReads, [])
})

test('registers only sidebar controls and settings and releases them on unload', t => {
  assert.equal(registration.id, '@miorin/dsh-session-list-toggle')
  assert.deepEqual(plugin.inject, ['slots', 'locale'])

  const cleanups = []
  const active = new Map()
  const storageListeners = new Set()
  const injectedSlots = []
  const services = []
  globalThis.window = {
    localStorage: {
      getItem() { return null },
      setItem() {},
    },
    addEventListener(type, listener) {
      if (type === 'storage') storageListeners.add(listener)
    },
    removeEventListener(type, listener) {
      if (type === 'storage') storageListeners.delete(listener)
    },
  }
  const ctx = {
    inject(deps) { services.push(deps) },
    effect(setup) { cleanups.push(setup()) },
    locale: {
      register(namespace, labels) {
        assert.equal(Object.keys(labels).length, 8)
        for (const dictionary of Object.values(labels)) {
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
  dispose()
  assert.equal(active.size, 0)
  assert.equal(storageListeners.size, 0)
})

test('uses lightweight row-level empty state aligned to the 34px content rail with subtle hover fill', async () => {
  const bundle = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  assert.doesNotMatch(bundle, /M2\.37067 11\.2497/)
  assert.doesNotMatch(bundle, /--dsw-alias-link/)
  assert.match(bundle, /role:\s*"status"[^}]*"data-dsh-workspace-attention-empty":\s*""|"data-dsh-workspace-attention-empty":\s*""[^}]*role:\s*"status"/)
  assert.match(bundle, /color:\s*var\(--dsw-alias-label-caption\);[\s\S]*?font-size:\s*12px;[\s\S]*?line-height:\s*28px;/)
  assert.match(bundle, /background-color:\s*var\(--dsw-alias-interactive-bg-hover\);[\s\S]*?color:\s*var\(--dsw-alias-label-secondary\);/)
})
