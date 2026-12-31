import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestConfigForm } from '@miorin/dsh-plugin-test-kit'
import { createListPreferences, DEFAULT_VIEW_STORAGE_KEY, HIDE_LIST_STORAGE_KEY } from '../src/client/preferences.ts'

function localPreferences(storage) {
  return createListPreferences(storage, createTestConfigForm({ view: 'all' }))
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    removeItem(key: string) { data.delete(key) },
    getItem(key: string) { return data.get(key) ?? null },
    setItem(key: string, value: string) { data.set(key, value) },
  }
}

test('defaults to false for missing, rejected, or unreadable storage values', () => {
  assert.equal(localPreferences(undefined).isHidden(), false)
  assert.equal(localPreferences(memoryStorage()).isHidden(), false)

  for (const rejected of ['', 'false', '1', 'yes', 'TRUE', ' true']) {
    const pref = localPreferences(memoryStorage({ [HIDE_LIST_STORAGE_KEY]: rejected }))
    assert.equal(pref.isHidden(), false, `expected rejected value ${JSON.stringify(rejected)} to read as false`)
  }

  const throwingStorage = {
    getItem() { throw new Error('SecurityError') },
    setItem() { throw new Error('QuotaExceededError') },
  }
  const pref = localPreferences(throwingStorage)
  assert.equal(pref.isHidden(), false)
  let calls = 0
  pref.subscribe(() => { calls++ })
  assert.equal(pref.setHidden(true), false)
  assert.equal(pref.isHidden(), true)
  assert.equal(calls, 1)
})

test('persists valid booleans, deduplicates notifications, and syncs external changes', () => {
  const storage = memoryStorage({ [HIDE_LIST_STORAGE_KEY]: 'true' })
  const pref = localPreferences(storage)
  assert.equal(pref.isHidden(), true)

  const seen: boolean[] = []
  const off = pref.subscribe(() => { seen.push(pref.isHidden()) })

  assert.equal(pref.setHidden(true), true)
  assert.deepEqual(seen, [])

  assert.equal(pref.setHidden(false), true)
  assert.equal(storage.getItem(HIDE_LIST_STORAGE_KEY), 'false')
  assert.deepEqual(seen, [false])

  storage.setItem(HIDE_LIST_STORAGE_KEY, 'true')
  pref.sync(HIDE_LIST_STORAGE_KEY)
  assert.equal(pref.isHidden(), true)
  assert.deepEqual(seen, [false, true])

  pref.sync(null)
  assert.deepEqual(seen, [false, true])

  off()
  assert.equal(pref.setHidden(false), true)
  assert.deepEqual(seen, [false, true])
})

test('seeds the first ready view but preserves a temporary choice and ignores later profile updates', async () => {
  const storage = memoryStorage({ [HIDE_LIST_STORAGE_KEY]: 'true' })
  const form = createTestConfigForm()
  const page = createListPreferences(storage, form)
  const other = createListPreferences(storage, form)
  other.cycle()
  assert.equal(await page.profile.set('view', 'attention'), false)
  form.publish({ status: 'ready', value: { view: 'attention' }, base: { view: 'all' }, user: {}, revision: 8 })
  assert.equal(page.currentView(), 'attention')
  assert.equal(other.currentView(), 'collapsed')
  assert.equal(await page.profile.set('view', 'all'), true)
  assert.equal(page.currentView(), 'attention')
  assert.equal(createListPreferences(storage, form).currentView(), 'all')
  page.view.applied('all')
  assert.equal(page.currentView(), 'all')
  assert.equal(other.currentView(), 'collapsed')
  assert.equal(page.isHidden(), true)
  assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), null)
  page.dispose()
  page.view.applied('attention')
  assert.equal(page.currentView(), 'all')
})

test('only a valid, unchanged legacy view migrates and the hidden flag remains local', async () => {
  const storage = memoryStorage({
    [DEFAULT_VIEW_STORAGE_KEY]: 'attention', [HIDE_LIST_STORAGE_KEY]: 'true', 'dsh.watched-sessions.default-view.v1': 'all',
  })
  const form = createTestConfigForm({ view: 'all' })
  const page = createListPreferences(storage, form)
  assert.equal(page.currentView(), 'attention')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(form.writes, [{ kind: 'mutate', ops: [{ op: 'set', path: ['view'], value: 'attention' }], expectedRevision: 1 }])
  assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), null)
  assert.equal(storage.getItem(HIDE_LIST_STORAGE_KEY), 'true')
  assert.equal(storage.getItem('dsh.watched-sessions.default-view.v1'), 'all')
  storage.setItem(DEFAULT_VIEW_STORAGE_KEY, 'collapsed')
  page.sync(null)
  assert.equal(page.profile.getSnapshot().view, 'attention')
  page.dispose()
  assert.equal(form.listenerCount, 0)
})

test('a rejected or superseded migration preserves the source and adopts the confirmed view', async () => {
  for (const rejectWrites of [true, false]) {
    const storage = memoryStorage({ [DEFAULT_VIEW_STORAGE_KEY]: 'attention' })
    const form = createTestConfigForm({ view: 'all' }, { rejectWrites })
    const page = createListPreferences(storage, form)
    if (!rejectWrites) storage.setItem(DEFAULT_VIEW_STORAGE_KEY, 'collapsed')
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), rejectWrites ? 'attention' : 'collapsed')
    assert.equal(page.currentView(), rejectWrites ? 'all' : 'attention')
  }
})

test('absent and corrupt local values never manufacture a profile choice', () => {
  for (const invalid of [null, '', ' all', 'All', 'toString', '__proto__', 'hidden', 'recent']) {
    const storage = memoryStorage(invalid === null ? {} : { [DEFAULT_VIEW_STORAGE_KEY]: invalid })
    const form = createTestConfigForm({ view: 'all' })
    const page = createListPreferences(storage, form)
    assert.equal(page.currentView(), 'all')
    assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), invalid)
    assert.deepEqual(form.writes, [])
  }
})

test('Atlas hide-list validates booleans, distinguishes inherited from explicit false, and updates immediately', () => {
  const storage = memoryStorage()
  const page = localPreferences(storage)
  const events: unknown[] = []
  page.hidden.subscribe(() => events.push(page.hidden.read()))
  assert.deepEqual(page.hidden.read(), { state: 'inherited', value: false })
  assert.equal(page.isHidden(), false)

  // Explicit false transitions inherited → explicit and notifies Atlas subscribers.
  page.hidden.write(false)
  assert.deepEqual(page.hidden.read(), { state: 'explicit', value: false })
  assert.equal(storage.getItem(HIDE_LIST_STORAGE_KEY), 'false')
  // Same-origin removal transitions explicit false → inherited false.
  storage.removeItem(HIDE_LIST_STORAGE_KEY)
  page.sync(HIDE_LIST_STORAGE_KEY)
  assert.deepEqual(page.hidden.read(), { state: 'inherited', value: false })
  // Explicit true hides immediately on this page without touching defaultView.
  page.hidden.write(true)
  assert.equal(page.isHidden(), true)
  assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), null)
  assert.deepEqual(events, [
    { state: 'explicit', value: false },
    { state: 'inherited', value: false },
    { state: 'explicit', value: true },
  ])

  for (const invalid of ['true', 'false', 1, 0, null, undefined]) {
    assert.throws(() => page.hidden.write(invalid as unknown as boolean), /Invalid/)
  }
  storage.setItem(HIDE_LIST_STORAGE_KEY, 'yes')
  assert.deepEqual(page.hidden.read(), { state: 'unavailable', reason: 'invalid' })
  assert.throws(() => page.hidden.write(true), /unavailable/)
  page.dispose()
  assert.deepEqual(page.hidden.read(), { state: 'unavailable', reason: 'inactive' })
  assert.throws(() => page.hidden.write(false), /Inactive/)
  assert.throws(() => page.hidden.subscribe(() => {}), /Inactive/)
})
