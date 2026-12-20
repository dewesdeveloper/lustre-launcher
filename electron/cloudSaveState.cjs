// cloudSaveState.cjs — что облачные сохранения знают об этом компьютере: папка, указанная
// игроком вручную, автосинхронизация, отпечаток папки после последней синхронизации, какая
// версия из облака сейчас на этом ПК; плюс счётчик подсказки «сохранения не в облаке».
// Это настройки этого компьютера (как installed-games.json), поэтому лежат файлом в userData,
// а не в хранилище страницы: до 0.2.29 они были в localStorage (ключи lustre_cloud_save_<id>).
// Сами сохранения — архивами на сервере (cloudSaves.cjs).
const fs = require('node:fs')
const path = require('node:path')
const { app } = require('electron')

const FILE = () => path.join(app.getPath('userData'), 'cloud-saves-state.json')

let cache = null

function load() {
  if (cache) return cache
  let data = null
  try { data = JSON.parse(fs.readFileSync(FILE(), 'utf8')) } catch { /* файла ещё нет или он повреждён */ }
  cache = {
    games: data && typeof data.games === 'object' && data.games ? data.games : {},
    nudge: data && typeof data.nudge === 'object' && data.nudge ? data.nudge : {},
    migrated: !!data?.migrated,
  }
  return cache
}

function save() {
  // сначала во временный файл, потом переименование: оборванная запись не испортит файл
  const file = FILE()
  const tmp = file + '.tmp'
  try {
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 1), 'utf8')
    fs.renameSync(tmp, file)
  } catch (e) {
    console.error('[cloud-save-state] write:', e?.message || e)
  }
}

const validId = (id) => Number.isSafeInteger(Number(id)) && Number(id) > 0

// Только известные поля нужных типов: рендерер не может записать сюда что угодно
function clean(state) {
  const out = {}
  if (!state || typeof state !== 'object') return out
  if (typeof state.override === 'string' && state.override.length <= 2048) out.override = state.override
  if (typeof state.auto === 'boolean') out.auto = state.auto
  if (typeof state.fingerprint === 'string' && state.fingerprint.length <= 512) out.fingerprint = state.fingerprint
  if (Number.isSafeInteger(state.versionId) && state.versionId > 0) out.versionId = state.versionId
  if (Number.isFinite(state.syncedAt) && state.syncedAt > 0) out.syncedAt = state.syncedAt
  return out
}

function cleanNudge(n) {
  const out = {}
  if (n && Number.isFinite(n.last) && n.last > 0) out.last = n.last
  if (n && Number.isSafeInteger(n.count) && n.count >= 0 && n.count < 1000) out.count = n.count
  return out
}

function get(gameId) {
  if (!validId(gameId)) return {}
  return { ...(load().games[String(Number(gameId))] || {}) }
}

/** Изменить состояние игры. Поле со значением undefined/null удаляется */
function set(gameId, patch) {
  if (!validId(gameId) || !patch || typeof patch !== 'object') return get(gameId)
  const key = String(Number(gameId))
  const cur = load().games[key] || {}
  const merged = { ...cur }
  for (const k of ['override', 'auto', 'fingerprint', 'versionId', 'syncedAt']) {
    if (!(k in patch)) continue
    if (patch[k] === undefined || patch[k] === null) delete merged[k]
    else merged[k] = patch[k]
  }
  const next = clean(merged)
  if (Object.keys(next).length) cache.games[key] = next
  else delete cache.games[key]
  save()
  return { ...next }
}

/** Игру убрали из библиотеки — её настройки на этом ПК больше не нужны */
function forget(gameId) {
  if (!validId(gameId)) return false
  const key = String(Number(gameId))
  if (!(key in load().games)) return false
  delete cache.games[key]
  save()
  return true
}

function getNudge() { return { ...load().nudge } }
function setNudge(n) { load().nudge = cleanNudge(n); save(); return getNudge() }

/**
 * Перенос из localStorage (один раз). Уже записанное в файл не перезаписывается.
 * games — { [gameId]: state }, nudge — счётчик подсказки. Возвращает число перенесённых игр.
 */
function importLegacy(games, nudge) {
  const st = load()
  if (st.migrated) return 0
  let n = 0
  if (games && typeof games === 'object') {
    for (const [id, state] of Object.entries(games)) {
      if (!validId(id) || st.games[String(Number(id))]) continue
      const c = clean(state)
      if (Object.keys(c).length) { st.games[String(Number(id))] = c; n++ }
    }
  }
  if (!Object.keys(st.nudge).length) st.nudge = cleanNudge(nudge)
  st.migrated = true
  save()
  return n
}

const migrated = () => load().migrated

/** Синхронные вызовы из рендерера: состояние нужно сразу, как раньше из localStorage */
function registerIpc(ipcMain) {
  ipcMain.on('cloud-save-state:get', (e, gameId) => { e.returnValue = get(gameId) })
  ipcMain.on('cloud-save-state:set', (e, gameId, patch) => { e.returnValue = set(gameId, patch) })
  ipcMain.on('cloud-save-state:forget', (e, gameId) => { e.returnValue = forget(gameId) })
  ipcMain.on('cloud-save-state:nudge-get', (e) => { e.returnValue = getNudge() })
  ipcMain.on('cloud-save-state:nudge-set', (e, n) => { e.returnValue = setNudge(n) })
  ipcMain.on('cloud-save-state:migrated', (e) => { e.returnValue = migrated() })
  ipcMain.on('cloud-save-state:import', (e, games, nudge) => { e.returnValue = importLegacy(games, nudge) })
}

module.exports = { get, set, forget, getNudge, setNudge, importLegacy, migrated, registerIpc, _reset: () => { cache = null } }
