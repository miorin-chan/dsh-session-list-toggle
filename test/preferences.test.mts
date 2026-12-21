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

test('Atlas confirms the device view and immediately updates only the applying page', () => {
  const storage = memoryStorage({ [HIDE_LIST_STORAGE_KEY]: 'true', 'dsh.watched-sessions.default-view.v1': 'attention' })
  const writes = []
  const page = createListPreferences({ ...storage, setItem(key, value) { writes.push([key, value]); storage.setItem(key, value) } })
  const other = createListPreferences(storage)
  const seen = []
  const stop = page.view.subscribe(() => seen.push([page.view.read(), page.currentView()]))
  page.cycle()
  assert.deepEqual(page.view.read(), { state: 'inherited', value: 'attention' })
  assert.equal(page.currentView(), 'all')
  page.view.write('collapsed')
  assert.deepEqual(seen, [[{ state: 'explicit', value: 'collapsed' }, 'collapsed']])
  assert.equal(page.isHidden(), true)
  assert.equal(page.defaultView(), 'collapsed')
  assert.equal(createListPreferences(storage).currentView(), 'collapsed')
  other.sync(DEFAULT_VIEW_STORAGE_KEY)
  assert.equal(other.currentView(), 'attention')
  assert.equal(other.defaultView(), 'collapsed')
  page.cycle()
  assert.equal(page.currentView(), 'attention')
  page.view.write('collapsed')
  assert.equal(page.currentView(), 'collapsed')
  assert.equal(seen.length, 1)
  assert.deepEqual(writes, [[DEFAULT_VIEW_STORAGE_KEY, 'collapsed']])
  assert.equal(storage.getItem('dsh.watched-sessions.default-view.v1'), 'attention')
  stop()
  page.view.write('attention')
  assert.equal(seen.length, 1)
})

test('Atlas observes the saving source even when ordinary controls keep displaying attention', () => {
  const storage = memoryStorage()
  const page = createListPreferences(storage)
  const seen = []
  page.view.subscribe(() => seen.push(page.view.read()))
  page.cycle()
  page.setHidden(true)
  assert.equal(page.saveDefaultView('attention'), true)
  storage.data.delete(DEFAULT_VIEW_STORAGE_KEY)
  assert.deepEqual(page.view.read(), { state: 'inherited', value: 'attention' })
  page.sync(DEFAULT_VIEW_STORAGE_KEY)
  page.sync(DEFAULT_VIEW_STORAGE_KEY)
  assert.equal(page.currentView(), 'all')
  assert.deepEqual(seen, [{ state: 'explicit', value: 'attention' }, { state: 'inherited', value: 'attention' }])
  page.dispose()
  page.saveDefaultView('collapsed')
  assert.equal(seen.length, 2)
})

test('unreadable and invalid storage are never authorized by the display fallback', () => {
  let writes = 0
  const setItem = () => { writes++ }
  for (const storage of [undefined, { getItem() { throw Error('denied') }, setItem }, { getItem: () => 'unknown', setItem }]) {
    const page = createListPreferences(storage)
    assert.equal(page.defaultView(), 'attention')
    assert.equal(page.view.read().state, 'unavailable')
    assert.throws(() => page.view.write('all'), /unavailable/)
    assert.equal(page.currentView(), 'attention')
  }
  const storage = memoryStorage()
  const page = createListPreferences({ ...storage, setItem })
  for (const invalid of ['__proto__', 'All', '', ' all', null, { value: 'all' }]) {
    assert.throws(() => page.view.write(invalid), /Invalid/)
  }
  storage.data.set(DEFAULT_VIEW_STORAGE_KEY, 'invalid')
  assert.throws(() => page.view.write('collapsed'), /unavailable/)
  assert.equal(writes, 0)
})

test('failed, ignored, and unreadable writes never switch the page or notify success', () => {
  for (const failure of ['denied', 'ignored', 'unreadable', 'replaced']) {
    let stored = 'attention'
    let attempts = 0
    const page = createListPreferences({
      getItem(key) {
        if (key !== DEFAULT_VIEW_STORAGE_KEY) return null
        if (attempts && failure === 'unreadable') throw Error('denied')
        return stored
      },
      setItem() {
        attempts++
        if (failure === 'denied') throw Error('quota')
        if (failure === 'replaced') stored = 'all'
      },
    })
    page.cycle()
    let events = 0
    page.view.subscribe(() => { events++ })
    assert.throws(() => page.view.write('collapsed'), failure === 'denied' ? /failed/ : /unverified/)
    assert.equal(events, 0)
    assert.equal(attempts, 1)
    assert.equal(page.defaultView(), 'attention')
    assert.equal(page.currentView(), 'all')
  }
})

test('Atlas hide-list validates booleans, distinguishes inherited from explicit false, and updates immediately', () => {
  const storage = memoryStorage()
  const page = createListPreferences(storage)
  const events: unknown[] = []
  page.hidden.subscribe(() => events.push(page.hidden.read()))
  assert.deepEqual(page.hidden.read(), { state: 'inherited', value: false })
  assert.equal(page.isHidden(), false)

  // Explicit false transitions inherited → explicit and notifies Atlas subscribers.
  page.hidden.write(false)
  assert.deepEqual(page.hidden.read(), { state: 'explicit', value: false })
  assert.equal(storage.getItem(HIDE_LIST_STORAGE_KEY), 'false')
  // Same-origin removal transitions explicit false → inherited false.
  storage.data.delete(HIDE_LIST_STORAGE_KEY)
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
  storage.data.set(HIDE_LIST_STORAGE_KEY, 'yes')
  assert.deepEqual(page.hidden.read(), { state: 'unavailable', reason: 'invalid' })
  assert.throws(() => page.hidden.write(true), /unavailable/)
  page.dispose()
  assert.deepEqual(page.hidden.read(), { state: 'unavailable', reason: 'inactive' })
  assert.throws(() => page.hidden.write(false), /Inactive/)
  assert.throws(() => page.hidden.subscribe(() => {}), /Inactive/)
})
