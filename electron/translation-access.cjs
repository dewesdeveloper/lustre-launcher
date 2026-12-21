// Never accept a subscription flag from the renderer.
module.exports = function translationAccess(session, request = fetch) {
  let cached
  return async function allowed(refresh = false) {
    const id = session.info()?.id
    if (!id) { cached = undefined; return false }
    if (refresh || cached?.id !== id || cached.until <= Date.now()) {
      const entry = { id, until: Date.now() + 30000 }
      entry.result = (async () => {
        try {
          const res = await request('https://api.lustrehub.pro/subscriptions/', {
            headers: { Authorization: session.bearer(id) },
            redirect: 'error', signal: AbortSignal.timeout(8000),
          })
          return res.ok && (await res.json()).is_pro === true
        } catch { return false }
      })()
      cached = entry
    }
    const current = cached
    return (await current.result) && session.info()?.id === id
  }
}
