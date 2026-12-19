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
