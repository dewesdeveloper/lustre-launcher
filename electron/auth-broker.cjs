const { randomUUID } = require('node:crypto')
const post = new Set(('login verify-email confirm-login confirm-totp login-approval-status resend-code refresh logout change-password trusted-devices-revoke-others trusted-devices trusted-device-status trusted-device-revoke trust-device-start confirm-trust').split(' '))
function route(url, method) {
  const name = url.pathname.slice(6)
  return url.pathname.startsWith('/auth/') && (
    (method === 'POST' && post.has(name)) ||
    (method === 'GET' && /^(oauth\/result|oauth\/(start|link)\/[a-z0-9_-]+)$/.test(name)))
}
function createBroker({ session, dev, request = fetch }) {
  const refs = new Map()
  let generation = 0
  const prefix = 'lustre-private:'
  function protect(kind, value) {
    if (!value || typeof value !== 'string') return value
    for (const [id, entry] of refs) if (entry.kind === kind && entry.value === value) return id
    if (refs.size >= 512) refs.delete(refs.keys().next().value)
    const id = prefix + randomUUID()
    refs.set(id, {kind,value})
    return id
  }
  function resolve(kind, value) {
    if (typeof value !== 'string' || !value.startsWith(prefix)) return value
    const entry = refs.get(value)
    if (!entry || entry.kind !== kind) throw Error('Expired credential reference')
    return entry.value
  }
  function stored(key, raw, writing = false) {
    if (!raw || !['knownAccounts','deviceToken','deviceTokens'].includes(key)) return raw
    const convert = writing ? resolve : protect
    let data = JSON.parse(raw)
    if (key === 'knownAccounts') {
      for (const row of data) if (row.password) row.password = convert('password',row.password)
    } else if (key === 'deviceToken') data = convert('device_token',data)
    else for (const name of Object.keys(data)) data[name] = convert('device_token',data[name])
    return JSON.stringify(data)
  }
  function allowed(url) {
    return url.origin === 'https://api.lustrehub.pro' || (dev && url.origin === 'http://localhost:8080')
  }
  function blockDirect(details, done) {
    const url = new URL(details.url)
    done({cancel: !!(allowed(url) && route(url,details.method))})
  }
  async function send({href,method,body,device,ref,timeout}) {
    const started = generation
    const url = new URL(href)
    if (!allowed(url) || !route(url,method) || url.username || url.password) throw Error('Invalid auth destination')
    const id = session.info()?.id
    if (ref && ref !== id) throw Error('Stale session')
    const headers = {'Content-Type':'application/json'}
    for (const name of ['X-Device-Id','X-Device-Name','X-Device-Platform']) {
      if (typeof device?.[name] === 'string') headers[name] = device[name].replace(/[^\x20-\x7e]/g, '_').slice(0,256)
    }
    if (ref) headers.Authorization = session.bearer(ref)
    if (url.searchParams.has('poll')) url.searchParams.set('poll',resolve('poll',url.searchParams.get('poll')))
    if (method === 'POST' && body) {
      const obj = JSON.parse(body)
      if (obj.password && url.pathname === '/auth/login') obj.password = resolve('password',obj.password)
      for (const key of ['login_token','device_token','trust_token']) if (obj[key]) obj[key] = resolve(key,obj[key])
      if (Array.isArray(obj.device_tokens)) obj.device_tokens = obj.device_tokens.map(v=>resolve('device_token',v))
      body = JSON.stringify(obj)
    }
    const result = await request(url,{method,headers,body:method === 'GET' ? undefined : body,
      redirect:'error',credentials:'omit',signal:AbortSignal.timeout(Math.min(60000,Math.max(1000,Number(timeout)||30000)))})
    const data = result.status === 204 ? {} : await result.json()
    if (started !== generation) throw Error('Session cleared')
    if (data && typeof data === 'object') {
      if (data.token) {
        const jwt = data.token
        delete data.token
        if (result.ok) {
          if (session.info()?.id !== id || !session.save(jwt)) throw Error('Session superseded or invalid')
          data.session_ready = true
        }
      }
      for (const key of ['device_token','login_token','trust_token','poll']) if (data[key]) data[key] = protect(key,data[key])
    }
    return {status:result.status,data}
  }
  return {send,stored,blockDirect,reset:()=>{ generation++; refs.clear() }}
}
module.exports = { createBroker }
