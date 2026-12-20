// node scripts/dev/background-test.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const { test } = require('node:test')
const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8')
const flush = () => new Promise(resolve => setImmediate(resolve))

test('one tasklist per cycle, concurrent games, sleep and resume', async () => {
  let now = 0, calls = 0, scans = 0, tick
  const games = ['alpha', 'beta'].map(id => ({ id, exePath: id + '.exe' }))
  const mod = {}
  vm.runInNewContext(read('electron/process-watcher.cjs'), {
    module: mod, console, Date: { now: () => now },
    setInterval(fn, ms) { assert.equal(ms, 15000); tick = fn },
    require(name) {
      if (name === 'node:path') return path.win32
      if (name === './installer.cjs') return {
        loadRegistry: () => games, saveRegistry() {}, isLaunchScript: () => false,
      }
      if (name === 'node:child_process') return {
        execFile(cmd, args, opts, cb) {
          assert.equal(cmd, 'tasklist')
          calls++
          cb(null, games.map(g => JSON.stringify(g.exePath)).join('\n'))
        },
      }
      throw Error(name)
    },
  })
  const watcher = mod.exports
  watcher.startMonitoring(async (_, snapshot) => { scans++; await snapshot.names() }, 30000)
  games.forEach(g => watcher.track(g))
  const advance = async () => { now += 15000; tick(); await flush() }
  await advance()
  await advance()
  watcher.suspend()
  await advance()
  watcher.resume()
  await advance()
  assert.equal(scans, 2)
  assert.equal(calls, 3)
  assert.deepEqual(games.map(g => g.playtimeMs), [45000, 45000])
})

test('polling pauses, catches up once, preserves notifications and avoids overlap', async () => {
  let now = 0, state, visibility, release, runs = 0, notifications = 0
  const timers = new Map()
  const games = []
  const events = {}
  let focused = false, clocks = 0
  const document = { hidden: false, hasFocus: () => focused, addEventListener(_, fn) { visibility = fn } }
  const api = {}
  vm.runInNewContext(ts.transpile(read('src/utils/poll.ts'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }), {
    exports: api, document, Date: { now: () => now },
    window: { addEventListener(name, fn) { events[name] = fn }, electron: { onGameActivity(fn) { state = fn }, runningGames: async () => games } },
    setTimeout(fn, ms) { const id = {}; timers.set(id, { fn, due: now + ms }); return id },
    clearTimeout(id) { timers.delete(id) },
  })
  await flush()
  const advance = async ms => {
    now += ms
    assert.ok(timers.size <= 1)
    for (const [id, t] of [...timers]) {
      if (t.due <= now) { timers.delete(id); t.fn() }
    }
    await flush()
  }
  const stop = api.startPolling(() => {
    runs++
    return new Promise(resolve => { release = resolve })
  }, 100)
  const stopNotifications = api.startPolling(() => notifications++, 100, { whenHidden: true, duringGame: true })
  document.hidden = true
  visibility()
  await advance(500)
  assert.equal(notifications, 1)
  const stopClock = api.startPolling(() => clocks++, 100, { focusDuringGame: true })
  games.push(1, 2)
  state(true)
  document.hidden = false
  visibility()
  games.pop()
  state(games.length > 0)
  await flush()
  await advance(100)
  assert.equal(runs, 0)
  assert.equal(clocks, 0)
  focused = true
  events.focus()
  await advance(0)
  assert.equal(clocks, 1)
  stopClock()
  games.pop()
  state(games.length > 0)
  await flush()
  await advance(0)
  await advance(200)
  assert.equal(runs, 1)
  stop()
  stopNotifications()
  release()
  await flush()
  assert.equal(timers.size, 0)
})

test('game and window pauses compose without restarting user media', () => {
  const events = {}, attrs = new Set()
  let game, focused = true
  const root = {
    dataset: {},
    classList: { toggle(key, active) { if (active) attrs.add(key); else attrs.delete(key) } },
    toggleAttribute(key, active) { if (active) attrs.add(key); else attrs.delete(key) },
    hasAttribute: key => attrs.has(key),
  }
  class Video {
    constructor(props = {}) {
      Object.assign(this, { paused: false, loop: true, muted: true, dataset: {}, isConnected: true }, props)
    }
    hasAttribute(key) { return key === 'data-game-decor' || (key === 'data-ambient-video' && this.ambient) }
    pause() { this.paused = true }
    async play() { this.paused = false }
  }
  const videos = [new Video({ ambient: true }), new Video({ controls: true }), new Video({ srcObject: {} }),
    new Video({ muted: false }), new Video({ paused: true })]
  const api = {}
  const addEventListener = (key, fn) => { events[key] = fn }
  vm.runInNewContext(ts.transpile(read('src/utils/windowIdle.ts'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }), {
    exports: api, HTMLVideoElement: Video,
    require: () => ({ watchGameActivity(fn) { game = fn; fn(false) } }),
    window: { location: { pathname: '/', hash: '' }, addEventListener },
    document: { documentElement: root, hasFocus: () => focused,
      querySelectorAll: selector => selector === 'video' ? videos : videos.filter(v => v.ambient), addEventListener },
  })
  api.initWindowIdle()
  game(true)
  assert.deepEqual(videos.map(v => v.paused), [true, false, false, false, true])
  const added = new Video()
  videos.push(added)
  events.play({ target: added })
  assert.equal(added.paused, true)
  focused = false
  events.blur()
  game(false)
  assert.equal(videos[0].paused, true)
  focused = true
  events.pointermove()
  assert.equal(attrs.has('fx-paused'), false)
  assert.equal(attrs.has('data-decor-quiet'), false)
  assert.deepEqual(videos.map(v => v.paused), [false, false, false, false, true, false])
  focused = false
  events.blur()
  assert.deepEqual(videos.map(v => v.paused), [true, false, false, false, true, true])
  game(true)
  focused = true
  events.focus()
  assert.equal(videos[0].paused, true)
  game(false)
  assert.equal(videos[0].paused, false)
})

test('focused decor stays active without an inactivity timer and recovers after hidden state', () => {
  const events = {}, attrs = new Set(), api = {}
  const toggle = (name, value) => value ? attrs.add(name) : attrs.delete(name)
  const addEventListener = (name, fn) => { events[name] = fn }
  const document = { hidden: false, hasFocus: () => true, addEventListener,
    documentElement: { dataset: {}, classList: { toggle }, toggleAttribute: toggle },
    querySelectorAll: () => [] }
  vm.runInNewContext(ts.transpile(read('src/utils/windowIdle.ts'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }), { exports: api, require: () => ({ watchGameActivity() {} }), document,
    window: { addEventListener, location: { pathname: '/', hash: '' } } })
  api.initWindowIdle()
  for (let i = 0; i < 500; ++i) events.pointermove()
  assert.equal(attrs.size, 0)
  document.hidden = true
  events.visibilitychange()
  events.pointermove()
  assert.equal(attrs.has('data-decor-quiet'), true)
  document.hidden = false
  events.focus()
  assert.equal(attrs.size, 0)
  assert.equal(document.documentElement.dataset.appIdle, undefined)
})

test('recent game cache evicts oldest unused entry and ignores a late failure', () => {
  const api = {}
  vm.runInNewContext(ts.transpile(read('src/utils/recentGames.ts'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }), { exports: api })
  const cache = new api.RecentGames(2)
  cache.set(1, 'one')
  cache.set(2, 'old')
  assert.equal(cache.get(1), 'one')
  cache.set(3, 'three')
  assert.equal(cache.get(2), undefined)
  cache.set(2, 'new')
  cache.deleteIfCurrent(2, 'old')
  assert.equal(cache.get(2), 'new')
  cache.deleteIfCurrent(2, 'new')
  assert.equal(cache.get(2), undefined)
})
