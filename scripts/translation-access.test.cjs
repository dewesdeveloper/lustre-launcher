const test = require('node:test')
const assert = require('node:assert/strict')
const access = require('../electron/translation-access.cjs')

test('translation requires a current session and confirmed Pro', async () => {
  let id, pro = true, calls = 0
  const allowed = access({ info: () => ({ id }), bearer: () => 'test' }, async () => {
    calls++
    return { ok: true, json: async () => ({ is_pro: pro }) }
  })
  assert.equal(await allowed(), false)
  id = 'a'
  assert.equal(await allowed(), true)
  assert.equal(await allowed(), true)
  assert.equal(calls, 1)
  pro = false
  assert.equal(await allowed(true), false)
  pro = true
  id = 'b'
  assert.equal(await allowed(), true)
  id = 'c'
  pro = 'false'
  assert.equal(await allowed(), false)
})

test('a session change or network failure denies translation', async () => {
  let id = 'a'
  const session = { info: () => ({ id }), bearer: () => 'test' }
  const allowed = access(session, async () => {
    id = 'b'
    return { ok: true, json: async () => ({ is_pro: true }) }
  })
  assert.equal(await allowed(), false)
  assert.equal(await access(session, async () => { throw Error('offline') })(), false)
})
