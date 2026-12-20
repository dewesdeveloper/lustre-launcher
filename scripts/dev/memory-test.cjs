const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { EventEmitter } = require('node:events')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8')

test('repeated navigation and account subscriptions release only their own listener', () => {
  const ipcRenderer = new EventEmitter()
  let api
  const contextBridge = { exposeInMainWorld(_, value) { api = value } }
  vm.runInNewContext(read('electron/preload.cjs'), {
    process: { versions: {} }, require: () => ({ contextBridge, ipcRenderer }),
  })
  for (const [channel, register] of [['navigate', api.onNavigate], ['force-logout', api.onForceLogout]]) {
    let calls = 0
    const off = register(() => { calls++ })
    for (let i = 0; i < 1000; i++) {
      const cleanup = register(() => assert.fail('stale callback'))
      cleanup()
      cleanup()
      assert.equal(ipcRenderer.listenerCount(channel), 1)
    }
    ipcRenderer.emit(channel, {}, 'test')
    assert.equal(calls, 1)
    off()
    assert.equal(ipcRenderer.listenerCount(channel), 0)
  }
})

function load(file, env = {}) {
  const api = {}
  vm.runInNewContext(ts.transpile(read(file), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }), { exports: api, ...env })
  return api
}

test('expanded calls pause covered decoration but never a live stream', () => {
  const attrs = new Set()
  const root = {
    dataset: {}, hasAttribute: k => attrs.has(k), removeAttribute: k => attrs.delete(k),
    toggleAttribute: (k,on) => on ? attrs.add(k) : attrs.delete(k),
  }
  const decor = {
    loop:true, muted:true, paused:false, isConnected:true, dataset:{},
    hasAttribute: k => k === 'data-game-decor',
    pause(){this.paused=true}, async play(){this.paused=false},
  }
  const live = {...decor,srcObject:{}}
  const {trackCallWindow} = load('src/utils/windowIdle.ts', {
    require:()=>({}), document:{documentElement:root, querySelectorAll:()=>[decor,live]},
  })
  const compact = trackCallWindow(false)
  assert.equal(decor.paused,false)
  const first = trackCallWindow(true), second = trackCallWindow(true)
  first()
  assert.equal(decor.paused,true)
  assert.equal(live.paused,false)
  second()
  assert.equal(decor.paused,false)
  assert.ok(attrs.has('data-call-active'))
  compact()
  assert.equal(attrs.size,0)
})

test('catalog rank breaks close matches without overriding exact titles', () => {
  const {catalogRelevance,scoreGame,compileQuery}=load('src/utils/gameSearch.ts',{})
  const q=compileQuery('portal')
  assert.ok(catalogRelevance(50,850)>catalogRelevance(52,300))
  assert.equal(catalogRelevance(0,1000),0)
  assert.ok(scoreGame({title:'Portal'},q)>catalogRelevance(scoreGame({title:'Portal 2'},q),1000))
})

test('catalog warm-up respects idle budget and resumes without another full traversal', () => {
  let now=0, pending, visits=0
  const window={
    requestIdleCallback(fn){pending=fn; return 1},
    cancelIdleCallback(){pending=null},
  }
  const api=load('src/utils/gameSearch.ts',{window,performance:{now:()=>now++}})
  const games=new Proxy(Array.from({length:6},(_,i)=>({title:'Catalog '+i})),{
    get(a,k){if (/^\d+$/.test(k)) visits++; return a[k]},
  })
  const cancel=api.warmSearchIndex(games)
  pending({timeRemaining:()=>0})
  assert.equal(visits,0)
  pending({timeRemaining:()=>10})
  assert.equal(visits,2)
  cancel()
  assert.equal(pending,null)
  api.warmSearchIndex(games)
  for(let i=0;pending && i<10;i++){
    const fn=pending
    pending=null
    fn({didTimeout:true})
  }
  assert.equal(visits,games.length)
  api.warmSearchIndex(games)
  assert.equal(pending,null)
})

test('lookup cache keeps recent keys within its bound under churn', () => {
  const { LimitedCache } = load('src/utils/limitedCache.ts')
  const cache = new LimitedCache(256)
  cache.set(0, 'active')
  for (let i=1; i<=100000; i++) {
    assert.equal(cache.get(0), 'active')
    cache.set(i, i)
  }
  assert.equal(cache.size, 256)
  assert.equal(cache.has(1), false)
  assert.equal(cache.get(100000), 100000)
})

test('store and local game picker share requests, release cache and retry failures', async () => {
  let requests = 0, expire
  const api = { get: async () => {
    if (++requests === 1) throw Error('offline')
    return { data: [1,2].map(id => ({ id, title: 'Game', tags: ['Action'], is_adult: id === 2 })) }
  }}
  const index = load('src/api/gameIndex.ts', {
    require: () => api, window: { setTimeout: fn => { expire = fn } },
  })
  assert.equal((await index.loadIndex()).length, 0)
  const [a,b] = await Promise.all([index.loadIndex(),index.loadIndex()])
  assert.equal(a,b)
  assert.equal(a[0].tags[0], b[1].tags[0])
  assert.equal(b[1].is_adult,true)
  assert.equal(requests,2)
  expire()
  assert.equal(index.peekIndex(),null)
  assert.equal(a.length,2)
  assert.notEqual(await index.loadIndex(),a)
})

test('releasing support previews on unmount, without sending files', () => {
  const active = new Set()
  let next = 0, cleanup
  const URL = {
    createObjectURL() { active.add(++next); return next },
    revokeObjectURL(id) { assert.ok(active.delete(id)) },
  }
  const modules = {
    react: {
      useRef: current => ({ current }),
      useState: initial => [initial, () => {}],
      useEffect: mount => { cleanup = mount() },
    },
    'react/jsx-runtime': { jsx: (_, props) => props, jsxs: (_, props) => props },
    '@tabler/icons-react': {},
    '../../../api/support': {
      SUPPORT_IMAGE_EXT: /png$/, SUPPORT_BLOCKED_EXT: /never$/, SUPPORT_MAX_ATTACHMENTS: 4,
      SUPPORT_IMAGE_MAX: 100, uploadSupportAttachment: async () => ({ token: 'test' }),
    },
  }
  const { SupportComposer } = load('src/pages/support/components/SupportComposer.tsx', {
    URL, require: name => modules[name],
  })
  for (let i = 0; i < 100; i++) {
    const form = SupportComposer({ draft: '' })
    form.onDrop({ preventDefault() {}, dataTransfer: { files: [{ name: 'sample.png', size: 2 }] } })
    assert.equal(active.size, 1)
    cleanup()
    assert.equal(active.size, 0)
  }
})

test('compact catalog preserves known tags, order and shared language metadata', () => {
  const { expandCompactCatalog } = load('src/pages/market/catalogCompact.ts')
  const [a,b] = expandCompactCatalog({
    tags: [[1,'One',''],[2,'Two','']], langs: ['RU'],
    games: [{tags:[2,1],languages:[[0,5]]},{tags:[99,2],languages:[[0,5]]}],
  })
  assert.equal(a.tags[0], b.tags[0])
  assert.equal(b.tags.length, 1)
  assert.equal(a.tags[1].name, 'One')
  assert.equal(a.languages[0], b.languages[0])
  assert.equal(b.languages[0].subtitles, true)
})

test('tray start always releases the temporary stylesheet, even if show wins the race', async () => {
  for (const timing of ['normal', 'early', 'during', 'late']) {
    let win, finish
    const removed = []
    const mod = {}
    class BrowserWindow extends EventEmitter {
      constructor(options) {
        super()
        this.visible = options.show
        this.webContents = Object.assign(new EventEmitter(), {
          isDestroyed: () => false,
          insertCSS: () => new Promise(resolve => { finish = resolve }),
          removeInsertedCSS: async key => removed.push(key),
        })
      }
      loadFile() {}
      isVisible() { return this.visible }
      show() { this.visible = true; this.emit('show') }
    }
    vm.runInNewContext(read('electron/windows.cjs'), {
      module: mod, __dirname, process: { argv: timing === 'normal' ? [] : ['--hidden'], env: {} },
      require: name => name === 'electron' ? {BrowserWindow} : name === 'node:path' ? path : { isGateActive: () => false },
    })
    mod.exports.init({ setMainWindow: w => { win = w } })
    mod.exports.createWindow()
    if (timing === 'early') win.show()
    win.webContents.emit('dom-ready')
    if (timing === 'during') win.show()
    if (finish) finish('style')
    await new Promise(resolve => setImmediate(resolve))
    if (timing === 'late') win.show()
    win.webContents.emit('dom-ready')
    assert.equal(win.webContents.listenerCount('dom-ready'), 0)
    assert.deepEqual(removed, ['during','late'].includes(timing) ? ['style'] : [])
  }
})
