const { randomUUID } = require('node:crypto')

function createSession({ load, persist, isAppUrl, dev = false }) {
  let active
  function select(jwt) {
    if (!jwt) return null
    try {
      const parts = jwt.split('.')
      if (parts.length !== 3 || !/^[A-Za-z0-9_.-]+$/.test(jwt)) return null
      const { user_id, exp } = JSON.parse(Buffer.from(parts[1], 'base64url'))
      if (!Number.isSafeInteger(user_id) || user_id <= 0) return null
      return { jwt, id: 'lustre-session-' + randomUUID(), exp: Number.isFinite(exp) ? exp * 1000 : null, user_id }
    } catch { return null }
  }
  function info() {
    if (active === undefined) active = select(load())
    if (!active) return null
    const { id, exp, user_id } = active
    return { id, exp, user_id }
  }
  function save(jwt) {
    const next = select(jwt)
    if (!next) return false
    if (active?.jwt === jwt) return true
    if (!persist(jwt)) persist(null)
    active = next
    return true
  }
  function clear() {
    active = null
    return persist(null)
  }
  function authorize(details, callback) {
    const headers = details.requestHeaders
    const name = Object.keys(headers).find(k => k.toLowerCase() === 'authorization')
    if (!name || !String(headers[name]).startsWith('Bearer lustre-session-')) return callback({})
    try {
      const origin = new URL(details.url).origin
      const allowed = origin === 'https://api.lustrehub.pro' || (dev && origin === 'http://localhost:8080')
      const frame = details.frame
      if (!allowed || !frame || frame.parent || !isAppUrl(frame.url) ||
          !active || headers[name] !== 'Bearer ' + active.id) return callback({ cancel: true })
      headers[name] = 'Bearer ' + active.jwt
      return callback({ requestHeaders: headers })
    } catch { return callback({ cancel: true }) }
  }
  function bearer(id) {
    if (!active || active.id !== id) throw Error('Stale session')
    return 'Bearer ' + active.jwt
  }
  return { info, save, clear, authorize, bearer }
}
module.exports = { createSession }
