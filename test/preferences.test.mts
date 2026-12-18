import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createListPreferences, DEFAULT_VIEW_STORAGE_KEY, HIDE_LIST_STORAGE_KEY } from '../src/client/preferences.ts'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem(key: string) { return data.get(key) ?? null },
    setItem(key: string, value: string) { data.set(key, value) },
  }
}

test('defaults to false for missing, rejected, or unreadable storage values', () => {
  assert.equal(createListPreferences(undefined).isHidden(), false)
  assert.equal(createListPreferences(memoryStorage()).isHidden(), false)

  for (const rejected of ['', 'false', '1', 'yes', 'TRUE', ' true']) {
    const pref = createListPreferences(memoryStorage({ [HIDE_LIST_STORAGE_KEY]: rejected }))
    assert.equal(pref.isHidden(), false, `expected rejected value ${JSON.stringify(rejected)} to read as false`)
  }

  const throwingStorage = {
    getItem() { throw new Error('SecurityError') },
    setItem() { throw new Error('QuotaExceededError') },
  }
  const pref = createListPreferences(throwingStorage)
  assert.equal(pref.isHidden(), false)
  let calls = 0
  pref.subscribe(() => { calls++ })
  assert.equal(pref.setHidden(true), false)
  assert.equal(pref.isHidden(), true)
  assert.equal(calls, 1)
})

test('persists valid booleans, deduplicates notifications, and syncs external changes', () => {
  const storage = memoryStorage({ [HIDE_LIST_STORAGE_KEY]: 'true' })
  const pref = createListPreferences(storage)
  assert.equal(pref.isHidden(), true)

  const seen: boolean[] = []
  const off = pref.subscribe(() => { seen.push(pref.isHidden()) })

  assert.equal(pref.setHidden(true), true)
  assert.deepEqual(seen, [])

  assert.equal(pref.setHidden(false), true)
  assert.equal(storage.data.get(HIDE_LIST_STORAGE_KEY), 'false')
  assert.deepEqual(seen, [false])

  storage.data.set(HIDE_LIST_STORAGE_KEY, 'true')
  pref.sync(HIDE_LIST_STORAGE_KEY)
  assert.equal(pref.isHidden(), true)
  assert.deepEqual(seen, [false, true])

  pref.sync(null)
  assert.deepEqual(seen, [false, true])

  off()
  assert.equal(pref.setHidden(false), true)
  assert.deepEqual(seen, [false, true])
})

test('each saved mode seeds a new page without changing the current page or the hidden flag', () => {
  for (const [initial, next] of [['all', 'collapsed'], ['collapsed', 'attention'], ['attention', 'all']] as const) {
    const storage = memoryStorage({ [HIDE_LIST_STORAGE_KEY]: 'true' })
    const current = createListPreferences(storage)
    assert.equal(current.currentView(), 'attention')
    assert.equal(current.saveDefaultView(initial), true)
    assert.equal(current.defaultView(), initial)
    assert.equal(current.currentView(), 'attention')
    const page = createListPreferences(storage)
    assert.equal(page.currentView(), initial)
    assert.equal(page.isHidden(), true)
    page.setHidden(false)
    assert.equal(page.nextView(), next)
    page.cycle()
    assert.equal(page.currentView(), next)
    assert.equal(page.defaultView(), initial)
    assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), initial)
    assert.equal(createListPreferences(storage).currentView(), initial)
  }
})

test('syncing or clearing a saved view updates settings without resetting live choices', () => {
  const storage = memoryStorage()
  const page = createListPreferences(storage)
  page.cycle()
  const seen: string[] = []
  page.subscribe(() => seen.push(page.defaultView()))
  storage.data.set(DEFAULT_VIEW_STORAGE_KEY, 'collapsed')
  page.sync('dsh.watched-sessions.default-view.v1')
  assert.deepEqual(seen, [])
  page.sync(DEFAULT_VIEW_STORAGE_KEY)
  page.sync(DEFAULT_VIEW_STORAGE_KEY)
  assert.deepEqual(seen, ['collapsed'])
  assert.equal(page.currentView(), 'all')
  storage.data.clear()
  page.sync(null)
  assert.deepEqual(seen, ['collapsed', 'attention'])
  assert.equal(page.currentView(), 'all')
})

test('rejects unknown values and keeps the last valid selection on a failed save', () => {
  for (const invalid of ['', ' all', 'All', 'toString', '__proto__', 'hidden', 'recent']) {
    const storage = memoryStorage({ [DEFAULT_VIEW_STORAGE_KEY]: invalid })
    const page = createListPreferences(storage)
    assert.equal(page.currentView(), 'attention')
    assert.equal(page.saveDefaultView(invalid), false)
    assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), invalid)
  }
  for (const storage of [undefined, {
    getItem() { throw new Error('SecurityError') },
    setItem() { throw new Error('QuotaExceededError') },
  }]) {
    const page = createListPreferences(storage)
    assert.equal(page.currentView(), 'attention')
    assert.equal(page.saveDefaultView('all'), false)
    assert.equal(page.defaultView(), 'attention')
  }
  const storage = memoryStorage({ [DEFAULT_VIEW_STORAGE_KEY]: 'all' })
  const page = createListPreferences({ ...storage, setItem() { throw new Error('QuotaExceededError') } })
  page.subscribe(() => assert.fail('failed saves must not notify'))
  assert.equal(page.saveDefaultView('collapsed'), false)
  assert.equal(page.defaultView(), 'all')
  assert.equal(storage.getItem(DEFAULT_VIEW_STORAGE_KEY), 'all')
})
