// deviceStore.cjs — данные лаунчера об этом компьютере, которые раньше лежали в localStorage
// страницы: что скачано и какие обновления игр идут (торренты, itch.io), очередь автоустановки,
// управление загрузками с телефона, заметки игрока из оверлея. Это не вид интерфейса, а данные,
// потеря которых что-то ломает, поэтому они лежат файлом в userData (как installed-games.json).
// Ключи и значения — те же строки, что были в localStorage (src/utils/deviceStorage.ts).
// Облачные сохранения — отдельно, в cloudSaveState.cjs.
const fs = require('node:fs')
const path = require('node:path')
const { app } = require('electron')

const FILE = () => path.join(app.getPath('userData'), 'device-state.json')

/** Какие ключи сюда можно писать: рендерер не может завести здесь что угодно */
const KEYS = new Set([
  'lustre_torrent_hashes', 'lustre_torrent_update', 'lustre_torrent_update_skip', 'lustre_torrent_update_notified',
  'lustre_itch_versions', 'lustre_itch_update', 'lustre_itch_update_skip',
  'lustre_auto_install',
  'lustre_remote_downloads', 'lustre_auto_install_all',
])
const PREFIXES = ['lh_overlay_notes:']
const MAX_VALUE = 512 * 1024

const allowed = (key) => typeof key === 'string' && key.length <= 200 &&
  (KEYS.has(key) || PREFIXES.some((p) => key.startsWith(p) && key.length > p.length))

let cache = null

function load() {
  if (cache) return cache
  let data = null
  try { data = JSON.parse(fs.readFileSync(FILE(), 'utf8')) } catch { /* файла ещё нет или он повреждён */ }
  const values = {}
  if (data && typeof data.values === 'object' && data.values) {
    for (const [k, v] of Object.entries(data.values)) if (allowed(k) && typeof v === 'string') values[k] = v
  }
  cache = { values, migrated: !!data?.migrated }
  return cache
}

function save() {
  // сначала во временный файл, потом переименование: оборванная запись не испортит файл
  const file = FILE()
  const tmp = file + '.tmp'
  try {
    fs.writeFileSync(tmp, JSON.stringify(cache), 'utf8')
    fs.renameSync(tmp, file)
  } catch (e) {
    console.error('[device-store] write:', e?.message || e)
  }
}

function getItem(key) {
  if (!allowed(key)) return null
  const v = load().values[key]
  return typeof v === 'string' ? v : null
}

function setItem(key, value) {
  if (!allowed(key) || typeof value !== 'string' || value.length > MAX_VALUE) return false
  load().values[key] = value
  save()
  return true
}

function removeItem(key) {
  if (!allowed(key) || !(key in load().values)) return false
  delete cache.values[key]
  save()
  return true
}

/** Перенос из localStorage (один раз). Уже записанное в файл не перезаписывается. */
function importLegacy(entries) {
  const st = load()
  if (st.migrated) return 0
  let n = 0
  if (entries && typeof entries === 'object') {
    for (const [k, v] of Object.entries(entries)) {
      if (!allowed(k) || typeof v !== 'string' || v.length > MAX_VALUE || k in st.values) continue
      st.values[k] = v
      n++
    }
  }
  st.migrated = true
  save()
  return n
}

const migrated = () => load().migrated

/** Синхронные вызовы из рендерера: значения нужны сразу, как раньше из localStorage */
function registerIpc(ipcMain) {
  ipcMain.on('device-store:get', (e, key) => { e.returnValue = getItem(key) })
  ipcMain.on('device-store:set', (e, key, value) => { e.returnValue = setItem(key, value) })
  ipcMain.on('device-store:remove', (e, key) => { e.returnValue = removeItem(key) })
  ipcMain.on('device-store:migrated', (e) => { e.returnValue = migrated() })
  ipcMain.on('device-store:import', (e, entries) => { e.returnValue = importLegacy(entries) })
}

module.exports = { getItem, setItem, removeItem, importLegacy, migrated, allowed, registerIpc, _reset: () => { cache = null } }
