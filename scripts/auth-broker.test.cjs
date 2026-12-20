const {test} = require('node:test')
const assert = require('node:assert/strict')
const {createBroker} = require('../electron/auth-broker.cjs')
const {createSession} = require('../electron/session-vault.cjs')
const base = 'https://api.lustrehub.pro/auth/'
const jwt = n => 'stub.'+Buffer.from(JSON.stringify({user_id:n,exp:2000000000})).toString('base64url')+'.stub'
function setup() {
  const session = createSession({load:()=>null,persist:()=>true})
  let next, last
  const broker = createBroker({session, request:async(url, options)=>{
    last={url,options}
    return {ok:true,status:200,json:async()=>next}
  }})
  async function send(path,reply,body={},method='POST'){
    next=reply
    return (await broker.send({href:base+path,method,body:JSON.stringify(body),ref:session.info()?.id})).data
  }
  return {broker,session,send,last:()=>last}
}
test('saved passwords, trusted devices, login and confirmation',async()=>{
  const {broker,session,send,last}=setup()
  const original=JSON.stringify([{username:'demo',password:'fake-password'}])
  const safe=broker.stored('knownAccounts',original)
  assert.ok(!safe.includes('fake-password'))
  assert.equal(broker.stored('knownAccounts',safe,true),original)
  const login=await send('login',{login_token:'challenge'},JSON.parse(safe)[0])
  assert.equal(JSON.parse(last().options.body).password,'fake-password')
  assert.notEqual(login.login_token,'challenge')
  const result=await send('confirm-totp',{device_token:'device-secret',token:jwt(1)},login)
  assert.equal(JSON.parse(last().options.body).login_token,'challenge')
  assert.equal(result.token,undefined)
  assert.equal(result.session_ready,true)
  assert.notEqual(result.device_token,'device-secret')
  assert.equal(session.info().user_id,1)
  await send('refresh',{token:jwt(2)},{device_tokens:[result.device_token]})
  assert.equal(last().options.headers.Authorization,'Bearer '+jwt(1))
  assert.deepEqual(JSON.parse(last().options.body).device_tokens,['device-secret'])
  assert.equal(session.info().user_id,2)
  broker.reset()
  await assert.rejects(send('login',{},JSON.parse(safe)[0]))
})
test('OAuth poll and JWT stay in main',async()=>{
  const {send,last}=setup()
  const start=await send('oauth/start/github',{poll:'poll-secret'},null,'GET')
  assert.notEqual(start.poll,'poll-secret')
  const done=await send('oauth/result?poll='+encodeURIComponent(start.poll),{token:jwt(3)},null,'GET')
  assert.equal(last().url.searchParams.get('poll'),'poll-secret')
  assert.deepEqual(done,{session_ready:true})
})
test('deny redirects, foreign origins, direct requests and stale replies',async()=>{
  const {broker,session,send,last}=setup()
  await assert.rejects(broker.send({href:'https://example.invalid/auth/login',method:'POST'}))
  broker.blockDirect({url:base+'login',method:'POST'},r=>assert.equal(r.cancel,true))
  const pending=send('login',{token:jwt(1)})
  session.save(jwt(2))
  await assert.rejects(pending)
  assert.equal(last().options.redirect,'error')
  assert.equal(session.info().user_id,2)
})
test('logout invalidates pending sign-in even without an existing session',async()=>{
  const {broker,session,send}=setup()
  const pending=send('login',{token:jwt(1)})
  broker.reset()
  session.clear()
  await assert.rejects(pending)
  assert.equal(session.info(),null)
})
