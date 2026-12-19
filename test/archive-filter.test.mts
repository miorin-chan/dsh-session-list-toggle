import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { connectArchiveFilter } from '../src/client/archive-filter.ts'

const key = 'dsh.workspace.view.v5'
const service = 'miorinWorkspaceArchiveFilter'

function setup(t: TestContext) {
  const root = new Context()
  const timers = new Set<() => void>()
  let raw: string | null = null
  const reads = t.mock.fn((name: string) => {
    assert.equal(name, key)
    return raw
  })
  globalThis.window = {
    localStorage: { getItem: reads },
    setInterval(callback: () => void, delay: number) {
      assert.equal(delay, 250)
      timers.add(callback)
      return callback
    },
    clearInterval(callback: () => void) { timers.delete(callback) },
  }
  t.after(async () => {
    await root.fiber.dispose()
    delete globalThis.window
    assert.equal(timers.size, 0)
  })
  return {
    root, timers, reads,
    store(value: string | null) { raw = value },
    tick() { for (const callback of timers) callback() },
  }
}

test('local fallback polls only while subscribed and caches valid and malformed text', t => {
  const { root, timers, reads, store, tick } = setup(t)
  const source = connectArchiveFilter(root)
  const parse = t.mock.method(JSON, 'parse')
  const snapshots: string[] = []
  source.onStorage(key)
  assert.equal(reads.mock.callCount(), 0)
  store('{"archivedFilter":"only"}')
  assert.equal(source.getSnapshot(), 'only')
  const stop = source.subscribe(() => snapshots.push(source.getSnapshot()))
  const stopSecond = source.subscribe(() => {})
  assert.equal(timers.size, 1)
  const before = reads.mock.callCount()
  for (let i = 0; i < 4; i++) tick()
  source.onStorage('unrelated')
  assert.equal(reads.mock.callCount(), before + 4)
  assert.equal(parse.mock.callCount(), 1)
  store('{"state":{"archivedFilter":"show"}}')
  tick()
  assert.equal(source.getSnapshot(), 'default')
  store('bad json')
  tick()
  tick()
  assert.equal(parse.mock.callCount(), 3)
  store('{"archivedFilter":"show"}')
  source.onStorage(key)
  reads.mock.mockImplementationOnce(() => { throw new Error('denied') })
  tick()
  tick()
  store(null)
  source.onStorage(null)
  assert.deepEqual(snapshots, ['only', 'default', 'show', 'default', 'show', 'default'])
  stop()
  stop()
  assert.equal(timers.size, 1)
  stopSecond()
  assert.equal(timers.size, 0)
})

test('the optional provider can appear and disappear while a fallback is mounted', async t => {
  const { root, timers, reads, store } = setup(t)
  const source = connectArchiveFilter(root)
  const notifications = new Set<() => void>()
  let value = 'only'
  const provider = {
    getSnapshot: () => value,
    subscribe(fn: () => void) {
      notifications.add(fn)
      return () => { notifications.delete(fn) }
    },
  }
  const stop = source.subscribe(() => {})
  assert.equal(timers.size, 1)
  const invalid = root.plugin(ctx => { ctx.provide(service, { getSnapshot: () => 'only' }) })
  await invalid.await()
  assert.equal(timers.size, 1)
  assert.equal(source.getSnapshot(), 'default')
  await invalid.dispose()
  for (let i = 0; i < 2; i++) {
    value = 'only'
    const badge = root.plugin(ctx => { ctx.provide(service, provider) })
    await badge.await()
    assert.equal(source.getSnapshot(), 'only')
    assert.equal(timers.size, 0)
    assert.equal(notifications.size, 1)
    const before = reads.mock.callCount()
    store('{"archivedFilter":"show"}')
    source.onStorage(key)
    source.onStorage(null)
    value = 'invalid'
    for (const notify of notifications) notify()
    assert.equal(source.getSnapshot(), 'default')
    assert.equal(reads.mock.callCount(), before)
    await badge.dispose()
    assert.equal(notifications.size, 0)
    assert.equal(timers.size, 1)
    assert.equal(source.getSnapshot(), 'show')
  }
  stop()
  assert.equal(timers.size, 0)
})

test('a provider loaded first stays idle without a subscriber and list unload stops it before React cleanup', async t => {
  const { root, timers, reads } = setup(t)
  const listeners = new Set<() => void>()
  root.provide(service, {
    getSnapshot: () => 'show',
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
  })
  let source: ReturnType<typeof connectArchiveFilter>
  const list = root.plugin(ctx => { source = connectArchiveFilter(ctx) })
  await list.await()
  assert.equal(listeners.size, 0)
  const off = source.subscribe(() => {})
  assert.equal(listeners.size, 1)
  assert.equal(source.getSnapshot(), 'show')
  assert.equal(reads.mock.callCount(), 0)
  assert.equal(timers.size, 0)
  await list.dispose()
  assert.equal(listeners.size, 0)
  assert.equal(timers.size, 0)
  off()
  source.subscribe(() => {})()
  assert.equal(source.getSnapshot(), 'show')
  assert.equal(reads.mock.callCount(), 0)
  assert.equal(timers.size, 0)
})
