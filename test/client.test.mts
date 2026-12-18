import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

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

const trailing = 'sidebar.session.row.trailing'
const hover = 'sidebar.session.row.hover'
const factory = 'dsh-session-list-toggle.flat-workspace'

function mount(t, persist = 'dsh.workspace.view.v5') {
  assert.equal(registration.id, '@miorin/dsh-session-list-toggle')
  assert.deepEqual(plugin.inject, ['slots', 'locale'])

  const cleanups = []
  const active = new Map()
  const components = new Map()
  const store = { spec: { persist }, create() { assert.fail('the renderer owns store creation') } }
  const storageListeners = new Set()
  const injectedSlots = []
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
    inject(services) { assert.deepEqual(services, ['sessionDraftIndicators']) },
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
          for (const key of ['totalCount', 'retainedCount', 'followUpCount', 'archiveCount']) {
            assert.match(dictionary[key], /\{count\}/)
          }
        }
        active.set('locale', namespace)
        return () => active.delete('locale')
      },
    },
    slots: {
      entries(name) {
        assert.equal(name, 'sidebar.workspaces')
        return [{}, { store, children: { [trailing]: { kind: 'list' }, [hover]: { kind: 'list' } } }]
      },
      registerFactory(options, component) {
        cleanups.push(this.register(options, component))
      },
      inject(name, setup) {
        injectedSlots.push(name)
        cleanups.push(setup())
      },
      register(options, component) {
        assert.equal(typeof component, 'function')
        active.set(options.name, options)
        components.set(options.name, component)
        return () => {
          components.delete(options.name)
          active.delete(options.name)
        }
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
  return { active, components, storageListeners, injectedSlots, store, dispose }
}

test('registers row labels, sidebar controls and settings and releases all on unload', t => {
  const { active, components, storageListeners, injectedSlots, store, dispose } = mount(t)
  assert.equal(active.get('locale'), 'dsh-session-list-toggle')
  assert.deepEqual(injectedSlots, [trailing, hover, 'plugins.bundle.config', 'settings.general.item', 'sidebar.footer.action'])
  assert.deepEqual(active.get(factory), { name: factory, scope: 'root', inline: true, locale: 'workspace' })
  for (const name of [trailing, hover]) {
    assert.equal(active.get(name).store, store)
    assert.equal(active.get(name).id, factory)
    assert.equal(active.get(name).locale, 'workspace')
  }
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
  assert.equal(components.size, 0)
  assert.equal(storageListeners.size, 0)
})

test('incompatible browser view stores leave the native rows and existing controls alone', t => {
  const { active } = mount(t, 'other.view')
  assert.ok(active.has('sidebar.footer.action'))
  assert.ok(!active.has(trailing) && !active.has(hover))
})

test('flat rows show their own workspace and follow membership, name, locale and grouping changes', t => {
  const { components } = mount(t)
  const labels = { 'workspace.defaultName': '默认工作区', 'group.ungrouped': '未分组', 'field.workspaceName': '工作区名称' }
  let scans = 0
  let snapshot = { phase: 'pending', items: [] }
  const render = (slot, sessionId, groupBy = 'flat', surface = 'trailing') => renderToStaticMarkup(createElement(components.get(slot), {
    sessionId, surface, t: key => labels[key], useStore: select => select({ groupBy }), useWorkspaces: select => select(snapshot),
  }))
  assert.equal(render(trailing, 'one'), '')
  snapshot = { phase: 'ready', items: [
    { title: 'default-workspace', get sessionIds() { scans++; return ['one'] } },
    { title: '  模型评估 <A> & 项目组  ', sessionIds: ['two', 'one'] },
    { title: ' ', path: 'C:\\projects\\Design\\', sessionIds: ['three'] },
    { title: '', path: '/users/test/Sketches/', sessionIds: ['four'] },
  ] }
  for (const group of ['workspace', 'workspace-tree']) {
    assert.equal(render(trailing, 'one', group), '')
    assert.equal(render(hover, 'one', group), '')
  }
  assert.equal(scans, 0)
  assert.match(render(trailing, 'one'), /默认工作区/)
  labels['workspace.defaultName'] = 'Default workspace'
  assert.match(render(trailing, 'one'), /Default workspace/)
  const subtitle = render(trailing, 'two')
  const card = render(hover, 'two')
  assert.match(subtitle, /data-dsh-session-workspace="subtitle"/)
  assert.match(subtitle, /order:-1;flex:1 1 0;pointer-events:none/)
  assert.match(subtitle, /text-overflow:ellipsis.*white-space:nowrap.*模型评估 &lt;A&gt; &amp; 项目组/)
  assert.doesNotMatch(subtitle, /background-color|max-inline-size|tabindex|<span hidden/)
  assert.match(card, /overflow-wrap:anywhere.*工作区名称.*模型评估 &lt;A&gt; &amp; 项目组/)
  assert.doesNotMatch(card, /data-dsh-session-workspace="subtitle"/)
  assert.equal(render(factory, 'two'), subtitle)
  assert.equal(render(factory, 'two', 'flat', 'hover'), card)
  assert.match(render(trailing, 'three'), />Design</)
  assert.match(render(trailing, 'four'), />Sketches</)
  assert.match(render(trailing, 'orphan'), /未分组/)
  assert.equal(scans, 1)
  snapshot = { phase: 'ready', items: [{ title: '新项目', sessionIds: ['two', 'orphan'] }] }
  assert.match(render(trailing, 'one'), /未分组/)
  assert.match(render(trailing, 'two'), /新项目/)
  assert.match(render(hover, 'orphan'), /新项目/)
})

test('flat rows place actions beside the title and keep the workspace and time together below', async () => {
  const bundle = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const style = bundle.match(/WORKSPACE_ROW_STYLE = `([\s\S]*?)`/)?.[1]
  assert.ok(style)
  assert.match(style, /grid-template-columns: 16px minmax\(0, 1fr\) auto;/)
  assert.match(style, /display: flex;\s*grid-area: 2 \/ 2 \/ 3 \/ -1;/)
  assert.match(style, /\+ span \{\s*grid-area: 1 \/ 3;/)
  assert.doesNotMatch(style, /display: none|:hover/)
})

test('uses lightweight row-level empty state aligned to the 34px content rail with subtle hover fill', async () => {
  const bundle = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  assert.doesNotMatch(bundle, /M2\.37067 11\.2497/)
  assert.doesNotMatch(bundle, /--dsw-alias-link/)
  assert.match(bundle, /role:\s*"status"[^}]*"data-dsh-workspace-attention-empty":\s*""|"data-dsh-workspace-attention-empty":\s*""[^}]*role:\s*"status"/)
  assert.match(bundle, /color:\s*var\(--dsw-alias-label-caption\);[\s\S]*?font-size:\s*12px;[\s\S]*?line-height:\s*28px;/)
  assert.match(bundle, /background-color:\s*var\(--dsw-alias-interactive-bg-hover\);[\s\S]*?color:\s*var\(--dsw-alias-label-secondary\);/)
})
