import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHideListPreference, HIDE_LIST_STORAGE_KEY } from '../src/client/hide-list.ts'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem(key: string) { return data.get(key) ?? null },
    setItem(key: string, value: string) { data.set(key, value) },
  }
}

test('defaults to false for missing, rejected, or unreadable storage values', () => {
  assert.equal(createHideListPreference(undefined).getSnapshot(), false)
  assert.equal(createHideListPreference(memoryStorage()).getSnapshot(), false)

  for (const rejected of ['', 'false', '1', 'yes', 'TRUE', ' true']) {
    const pref = createHideListPreference(memoryStorage({ [HIDE_LIST_STORAGE_KEY]: rejected }))
    assert.equal(pref.getSnapshot(), false, `expected rejected value ${JSON.stringify(rejected)} to read as false`)
  }

  const throwingStorage = {
    getItem() { throw new Error('SecurityError') },
    setItem() { throw new Error('QuotaExceededError') },
  }
  const pref = createHideListPreference(throwingStorage)
  assert.equal(pref.getSnapshot(), false)
  let calls = 0
  pref.subscribe(() => { calls++ })
  assert.equal(pref.setEnabled(true), false)
  assert.equal(pref.getSnapshot(), true)
  assert.equal(calls, 1)
})

test('persists valid booleans, deduplicates notifications, and syncs external changes', () => {
  const storage = memoryStorage({ [HIDE_LIST_STORAGE_KEY]: 'true' })
  const pref = createHideListPreference(storage)
  assert.equal(pref.getSnapshot(), true)

  const seen: boolean[] = []
  const off = pref.subscribe(() => { seen.push(pref.getSnapshot()) })

  assert.equal(pref.setEnabled(true), true)
  assert.deepEqual(seen, [])

  assert.equal(pref.setEnabled(false), true)
  assert.equal(storage.data.get(HIDE_LIST_STORAGE_KEY), 'false')
  assert.deepEqual(seen, [false])

  storage.data.set(HIDE_LIST_STORAGE_KEY, 'true')
  pref.sync()
  assert.equal(pref.getSnapshot(), true)
  assert.deepEqual(seen, [false, true])

  pref.sync()
  assert.deepEqual(seen, [false, true])

  off()
  assert.equal(pref.setEnabled(false), true)
  assert.deepEqual(seen, [false, true])
})
