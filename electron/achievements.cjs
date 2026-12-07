// achievements.cjs — открытые достижения игр из репаков. Steam в репаке заменён эмулятором,
// и эмулятор сам записывает открытые достижения в файл. Здесь: найти эти файлы по appid игры
// Steam (и в папке самой игры), прочитать список открытых и следить за ним, пока идёт игра.
//
// Пути и форматы сверены с открытыми лаунчерами (Hydra, Achievement Watcher):
//   goldberg  — Goldberg / GSE / EMPRESS: achievements.json { "ИМЯ": { earned, earned_time } }
//   default   — CODEX / RUNE / RLE: [ИМЯ] Achieved=1 UnlockTime=…
//   onlinefix — OnlineFix: [ИМЯ] achieved=true timestamp=… (или Achieved=true TimeUnlocked=…)
//   skidrow   — SKIDROW: [Achievements] ИМЯ=1@…@время
//   rld       — RLD! / DODI: [ИМЯ] State=<hex uint32 LE> Time=<hex uint32 LE>
//   3dm       — 3DMGAME: [State] ИМЯ=0101, [Time] ИМЯ=<hex uint32 LE>
//   tenoke    — TENOKE: SteamData/user_stats.ini, [ACHIEVEMENTS] "ИМЯ" = {unlocked = true, time = …}
//   cream     — CreamAPI: [ИМЯ] achieved=true unlocktime=…
//   razor     — Razor1911: строки «ИМЯ 1 время»
//   ali213    — ALI213: Profile/<профиль>/Stats/Achievements.Bin, [ИМЯ] HaveAchieved=1 HaveAchievedTime=…
//   hoodlum   — Hoodlum / DARKSiDERS: [Achievements] ИМЯ=1, [AchievementsUnlockTimes] ИМЯ=время
//               (Achievement Watcher; узнаётся и по содержимому в файлах других форматов)
//   sse       — SmartSteamEmu: stats.bin, двоичный; имена — CRC32, отдаются как «crc32:<hex>»
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const POLL_MS = 4000
const MAX_FILE_BYTES = 4 * 1024 * 1024
const GAME_DIR_DEPTH = 8 // папки игр на Unreal глубокие (Engine/Binaries/ThirdParty/…)
const GAME_DIR_MAX_DIRS = 3000

function bases() {
  const home = os.homedir()
  const env = process.env
  const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming')
  const localAppData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const pub = path.join(env.PUBLIC || 'C:\\Users\\Public', 'Documents')
  let documents = path.join(home, 'Documents')
  try { documents = require('electron').app.getPath('documents') } catch { /* вне Electron (тесты) */ }
  return { appData, localAppData, pub, documents, programData: env.PROGRAMDATA || 'C:\\ProgramData' }
}

// Игры, у которых крэк пишет достижения под другим appid (как в Hydra)
const ALT_APP_IDS = {
  205100: ['217980', '31292'], // Dishonored
}

/** appid игры и его запасные варианты */
function appIdsOf(appId) {
  const id = String(appId)
  return [id, ...(ALT_APP_IDS[id] || [])]
}

/**
 * Goldberg/GSE иногда кладёт achievements.json на уровень глубже:
 * <Saves>/<appid>/<подпапка>/achievements.json
 */
function nestedGoldbergFiles(appId) {
  const { appData } = bases()
  const out = []
  for (const root of ['GSE Saves', 'Goldberg SteamEmu Saves']) {
    const dir = path.join(appData, root, String(appId))
    let items = []
    try { items = fs.readdirSync(dir, { withFileTypes: true }) } catch { continue }
    for (const it of items) if (it.isDirectory()) out.push({ file: path.join(dir, it.name, 'achievements.json'), kind: 'goldberg' })
  }
  return out
}

/** Известные места файлов достижений для appid: [{ file, kind }] (существование не проверяется) */
function knownFiles(appId) {
  return appIdsOf(appId).flatMap((id) => [...knownFilesFor(id), ...nestedGoldbergFiles(id)])
}

function knownFilesFor(id) {
  const { appData, localAppData, pub, documents, programData } = bases()
  const f = (kind, ...parts) => ({ file: path.join(...parts), kind })
  return [
    f('goldberg', appData, 'GSE Saves', id, 'achievements.json'),
    f('goldberg', appData, 'Goldberg SteamEmu Saves', id, 'achievements.json'),
    f('goldberg', appData, 'EMPRESS', 'remote', id, 'achievements.json'),
    f('goldberg', pub, 'EMPRESS', id, 'remote', id, 'achievements.json'),
    f('default', pub, 'Steam', 'CODEX', id, 'achievements.ini'),
    f('default', appData, 'Steam', 'CODEX', id, 'achievements.ini'),
    f('default', pub, 'Steam', 'RUNE', id, 'achievements.ini'),
    f('default', appData, 'RLE', id, 'achievements.ini'),
    f('default', appData, 'RLE', id, 'Achievements.ini'),
    f('onlinefix', pub, 'OnlineFix', id, 'Stats', 'Achievements.ini'),
    f('onlinefix', pub, 'OnlineFix', id, 'Achievements.ini'),
    f('skidrow', documents, 'SKIDROW', id, 'SteamEmu', 'UserStats', 'achiev.ini'),
    f('skidrow', documents, 'Player', id, 'SteamEmu', 'UserStats', 'achiev.ini'),
    f('skidrow', localAppData, 'SKIDROW', id, 'SteamEmu', 'UserStats', 'achiev.ini'),
    f('rld', programData, 'RLD!', id, 'achievements.ini'),
    f('rld', programData, 'Steam', 'Player', id, 'stats', 'achievements.ini'),
    f('rld', programData, 'Steam', 'RLD!', id, 'stats', 'achievements.ini'),
    f('rld', programData, 'Steam', 'dodi', id, 'stats', 'achievements.ini'),
    f('cream', appData, 'CreamAPI', id, 'stats', 'CreamAPI.Achievements.cfg'),
    f('razor', appData, '.1911', id, 'achievement'),
    f('sse', appData, 'SmartSteamEmu', id, 'stats.bin'),
    f('sse', appData, 'SmartSteamEmu', id, 'User', 'stats.bin'),
  ]
}

/**
 * Файлы в папке игры (неглубокий обход):
 *   SteamData/user_stats.ini        — TENOKE
 *   3DMGAME/<профиль>/stats/achievements.ini — 3DM
 *   Profile/<профиль>/Stats/Achievements.Bin — ALI213
 *   <appid>/achievements.json|ini   — Goldberg с local_save, steam_settings/<appid>, CODEX-подобные рядом с игрой
 */
function filesInGameDir(gameDir, appId) {
  const out = []
  if (!gameDir) return out
  const ids = new Set(appId ? appIdsOf(appId) : [])
  const profilesOf = (dir) => {
    try { return fs.readdirSync(dir, { withFileTypes: true }).filter((p) => p.isDirectory()) } catch { return [] }
  }
  const stack = [{ dir: gameDir, depth: 0 }]
  let visited = 0
  while (stack.length && visited < GAME_DIR_MAX_DIRS) {
    const { dir, depth } = stack.pop()
    visited++
    let items
    try { items = fs.readdirSync(dir, { withFileTypes: true }) } catch { continue }
    for (const it of items) {
      if (!it.isDirectory()) continue
      const full = path.join(dir, it.name)
      const lower = it.name.toLowerCase()
      if (lower === 'steamdata') {
        out.push({ file: path.join(full, 'user_stats.ini'), kind: 'tenoke' })
      } else if (lower === '3dmgame') {
        for (const p of profilesOf(full)) out.push({ file: path.join(full, p.name, 'stats', 'achievements.ini'), kind: '3dm' })
      } else if (lower === 'profile') {
        for (const p of profilesOf(full)) out.push({ file: path.join(full, p.name, 'Stats', 'Achievements.Bin'), kind: 'ali213' })
        if (depth < GAME_DIR_DEPTH) stack.push({ dir: full, depth: depth + 1 })
      } else if (ids.has(it.name)) {
        out.push({ file: path.join(full, 'achievements.json'), kind: 'goldberg' })
        out.push({ file: path.join(full, 'achievements.ini'), kind: 'default' })
        out.push({ file: path.join(full, 'Stats', 'Achievements.ini'), kind: 'onlinefix' })
        out.push({ file: path.join(full, 'stats.bin'), kind: 'sse' }) // SmartSteamEmu без StorageOnAppdata
        out.push({ file: path.join(full, 'stats.ini'), kind: 'hoodlum' })
        out.push({ file: path.join(full, 'achieve.dat'), kind: 'hoodlum' })
      } else if (depth < GAME_DIR_DEPTH) {
        stack.push({ dir: full, depth: depth + 1 })
      }
    }
  }
  return out
}

// ---------- разбор ----------

const truthy = (v) => v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? '').trim())

/** Время в секундах: секунды, миллисекунды или (у OnlineFix) микросекунды */
function toUnix(v) {
  const n = Number(String(v ?? '').trim())
  if (!Number.isFinite(n) || n <= 0) return 0
  if (n > 1e14) return Math.floor(n / 1e6)
  if (n > 1e11) return Math.floor(n / 1000)
  return Math.floor(n)
}

/** hex-строка little-endian uint32 («01000000» → 1) */
function hexLE32(v) {
  const hex = String(v ?? '').trim().replace(/[^0-9a-f]/gi, '')
  if (hex.length < 2) return 0
  const buf = Buffer.from(hex.padEnd(8, '0').slice(0, 8), 'hex')
  return buf.length >= 4 ? buf.readUInt32LE(0) : 0
}

function iniParse(text) {
  const out = {}
  let cur = ''
  for (const raw of text.replace(/^\uFEFF/, '').split(/[\r\n]+/)) {
    const line = raw.trim()
    if (!line || line.startsWith(';') || line.startsWith('#')) continue
    if (line.startsWith('[') && line.endsWith(']')) { cur = line.slice(1, -1).trim(); out[cur] ??= {}; continue }
    const eq = line.indexOf('=')
    if (eq < 0) continue
    out[cur] ??= {}
    out[cur][line.slice(0, eq).trim()] = line.slice(eq + 1).trim()
  }
  return out
}

/** Значение ключа без учёта регистра */
const pick = (obj, ...keys) => {
  if (!obj || typeof obj !== 'object') return undefined
  for (const k of keys) {
    const hit = Object.keys(obj).find((x) => x.toLowerCase() === k.toLowerCase())
    if (hit !== undefined) return obj[hit]
  }
  return undefined
}

const PARSERS = {
  goldberg(text) {
    const out = new Map()
    let data
    try { data = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { return out }
    const take = (name, v) => {
      if (!name || !v || typeof v !== 'object') return
      if (truthy(v.earned) || truthy(v.achieved) || truthy(v.unlocked)) out.set(String(name), toUnix(v.earned_time ?? v.unlock_time ?? v.time ?? 0))
    }
    if (Array.isArray(data)) for (const v of data) take(v?.name || v?.apiname, v)
    else if (data && typeof data === 'object') for (const [k, v] of Object.entries(data)) take(k, v)
    return out
  },
  default(text) {
    const ini = iniParse(text)
    // Hoodlum / DARKSiDERS кладут свой формат в те же имена файлов — узнаём по разделам
    if (pick(ini, 'AchievementsUnlockTimes')) return PARSERS.hoodlum(text)
    const out = new Map()
    for (const [name, kv] of Object.entries(ini)) {
      if (/^steamachievements$/i.test(name)) {
        // CODEX: список «00000=ИМЯ» — имена открытых (время — в разделах самих достижений)
        for (const [k, v] of Object.entries(kv)) if (/^\d+$/.test(k) && v && !out.has(v)) out.set(v, 0)
        continue
      }
      if (truthy(pick(kv, 'Achieved'))) out.set(name, toUnix(pick(kv, 'UnlockTime')))
    }
    return out
  },
  onlinefix(text) {
    const out = new Map()
    for (const [name, kv] of Object.entries(iniParse(text))) {
      if (truthy(pick(kv, 'achieved'))) out.set(name, toUnix(pick(kv, 'timestamp', 'TimeUnlocked', 'UnlockTime')))
    }
    return out
  },
  skidrow(text) {
    const out = new Map()
    const sec = pick(iniParse(text), 'Achievements') || {}
    for (const [name, v] of Object.entries(sec)) {
      const parts = String(v).split('@')
      if (parts[0].trim() === '1') out.set(name, toUnix(parts[parts.length - 1]))
    }
    return out
  },
  rld(text) {
    const out = new Map()
    for (const [name, kv] of Object.entries(iniParse(text))) {
      if (/^steam$/i.test(name)) continue
      const state = pick(kv, 'State')
      if (state != null && hexLE32(state) === 1) out.set(name, hexLE32(pick(kv, 'Time')))
    }
    return out
  },
  '3dm'(text) {
    const out = new Map()
    const ini = iniParse(text)
    const state = pick(ini, 'State') || {}
    const time = pick(ini, 'Time') || {}
    for (const [name, v] of Object.entries(state)) if (String(v).trim() === '0101') out.set(name, hexLE32(time[name]))
    return out
  },
  tenoke(text) {
    const out = new Map()
    const sec = pick(iniParse(text), 'ACHIEVEMENTS') || {}
    for (const [rawName, v] of Object.entries(sec)) {
      const s = String(v)
      if (!/\bunlocked\s*=\s*true\b/i.test(s)) continue
      const t = /(?:^|[{,\s])time\s*=\s*(\d+)/i.exec(s)
      out.set(rawName.replace(/"/g, '').trim(), t ? toUnix(t[1]) : 0)
    }
    return out
  },
  cream(text) {
    const out = new Map()
    for (const [name, kv] of Object.entries(iniParse(text))) if (truthy(pick(kv, 'achieved'))) out.set(name, toUnix(pick(kv, 'unlocktime')))
    return out
  },
  hoodlum(text) {
    const out = new Map()
    const ini = iniParse(text)
    const state = pick(ini, 'Achievements') || {}
    const times = pick(ini, 'AchievementsUnlockTimes') || {}
    for (const [name, v] of Object.entries(state)) if (String(v).trim() === '1') out.set(name, toUnix(pick(times, name)))
    return out
  },
  /**
   * SmartSteamEmu stats.bin: int32 LE — число записей, дальше записи по 24 байта:
   * [0..4) CRC32 api-имени (uint32 LE), [8..12) время открытия, [20..24) значение.
   * Значение 0/1 — достижение (или статистика), > 1 — статистика. Имени в файле нет,
   * поэтому отдаём «crc32:<8 hex>»; рендерер сопоставляет со списком достижений игры.
   */
  sse(buf) {
    const out = new Map()
    if (!Buffer.isBuffer(buf) || buf.length < 4) return out
    const count = buf.readInt32LE(0)
    if (count < 0 || 4 + count * 24 !== buf.length) return out
    for (let i = 0; i < count; i++) {
      const at = 4 + i * 24
      if (buf.readInt32LE(at + 20) !== 1) continue
      out.set(`crc32:${buf.readUInt32LE(at).toString(16).padStart(8, '0')}`, toUnix(buf.readInt32LE(at + 8)))
    }
    return out
  },
  ali213(text) {
    const out = new Map()
    for (const [name, kv] of Object.entries(iniParse(text))) {
      if (truthy(pick(kv, 'HaveAchieved'))) out.set(name, toUnix(pick(kv, 'HaveAchievedTime')))
    }
    return out
  },
  razor(text) {
    const out = new Map()
    for (const line of text.split(/[\r\n]+/)) {
      const [name, unlocked, time] = line.trim().split(/\s+/)
      if (name && unlocked === '1') out.set(name, toUnix(time))
    }
    return out
  },
}

function parseFile({ file, kind }) {
  let st
  try { st = fs.statSync(file) } catch { return null }
  if (!st.isFile() || st.size > MAX_FILE_BYTES) return null
  let text
  try { text = fs.readFileSync(file, kind === 'sse' ? null : 'utf8') } catch { return null }
  try { return (PARSERS[kind] || PARSERS.default)(text) } catch { return null }
}

// ---------- поиск, чтение, слежение ----------

/** Файлы достижений игры, которые есть на диске: [{ file, kind }] */
function findFiles(appId, gameDir) {
  if (!appId && !gameDir) return []
  const seen = new Set()
  const out = []
  for (const f of [...(appId ? knownFiles(appId) : []), ...filesInGameDir(gameDir, appId)]) {
    const key = path.normalize(f.file).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    try { if (fs.statSync(f.file).isFile()) out.push(f) } catch { /* нет файла */ }
  }
  return out
}

/** Открытые достижения: { files, unlocked: [{ name, unlocked_at }] } (самое раннее время из всех файлов) */
function read(appId, gameDir, files) {
  const list = files || findFiles(appId, gameDir)
  const all = new Map()
  for (const f of list) {
    const m = parseFile(f)
    if (!m) continue
    for (const [name, at] of m) {
      if (!name) continue
      const prev = all.get(name)
      if (prev === undefined || (at && (!prev || at < prev))) all.set(name, at)
    }
  }
  return { files: list.map((f) => f.file), unlocked: [...all].map(([name, unlocked_at]) => ({ name, unlocked_at })) }
}

/**
 * Следить за достижениями во время игры. onNew([{name, unlocked_at}]) — открыты новые.
 * Возвращает функцию остановки; при остановке (игра закрылась) файлы читаются в последний раз —
 * эмулятор часто дописывает файл прямо перед выходом.
 *
 * opts.since (мс) — когда началась игра: достижения из первого снимка с временем открытия не
 *   раньше этого (игру заметили с опозданием — запуск в обход лаунчера) тоже считаются новыми.
 * opts.pollMs — период опроса (для тестов).
 *
 * Чего избегаем (всё это теряло уведомления):
 *  - файл создаётся эмулятором при первом достижении — список файлов обновляется часто, а не раз в минуту;
 *  - эмулятор пишет файл частями или время изменения не меняется — файлы перечитываются и без смены
 *    времени/размера, а чтение, давшее меньше достижений, чем раньше, считается недописанным.
 */
function watch(appId, gameDir, onNew, opts = {}) {
  const pollMs = Math.max(50, Number(opts.pollMs) || POLL_MS)
  const since = Number(opts.since) || 0
  const tickEvery = (ms) => Math.max(1, Math.round(ms / pollMs))
  let files = findFiles(appId, gameDir)
  const first = read(appId, gameDir, files).unlocked
  const known = new Set()
  const early = []
  for (const u of first) {
    // время эмулятора — секунды; запас 5 с на расхождение часов и округление
    if (since && u.unlocked_at && u.unlocked_at * 1000 >= since - 5000) early.push(u)
    else known.add(u.name)
  }
  const sig = new Map(files.map((f) => [f.file, sigOf(f.file)]))
  const counts = new Map() // файл → сколько открытых в нём при прошлом чтении
  let ticks = 0
  let stopped = false

  const emit = (list) => {
    const fresh = list.filter((u) => u.name && !known.has(u.name))
    if (!fresh.length) return
    for (const u of fresh) known.add(u.name)
    try { onNew(fresh) } catch (err) { console.warn('[Achievements]', err?.message || err) }
  }

  const check = (force) => {
    ticks++
    // новый файл (эмулятор создал его при первом достижении): известные места — каждые ~8 с,
    // полный обход папки игры — каждые ~20 с
    if (force || ticks % tickEvery(8000) === 0) {
      const fresh = force || ticks % tickEvery(20000) === 0 ? findFiles(appId, gameDir) : findFiles(appId, '')
      const have = new Set(files.map((f) => f.file))
      if (fresh.some((f) => !have.has(f.file))) files = mergeFiles(files, fresh)
    }
    let changed = force || ticks % tickEvery(12000) === 0
    for (const f of files) {
      const m = sigOf(f.file)
      if (m !== sig.get(f.file)) { changed = true; sig.set(f.file, m) }
    }
    if (!changed) return
    const all = new Map()
    for (const f of files) {
      const m = parseFile(f)
      if (!m) { sig.delete(f.file); continue } // не прочитался (занят эмулятором) — перечитаем
      const prev = counts.get(f.file) || 0
      if (m.size < prev) sig.delete(f.file) // меньше, чем было — файл недописан, перечитаем на следующем опросе
      else counts.set(f.file, m.size)
      for (const [name, at] of m) if (name && !all.has(name)) all.set(name, at)
    }
    emit([...all].map(([name, unlocked_at]) => ({ name, unlocked_at })))
  }

  if (early.length) setTimeout(() => { if (!stopped) emit(early) }, 0)
  const timer = setInterval(() => { try { check(false) } catch (err) { console.warn('[Achievements]', err?.message || err) } }, pollMs)
  return () => {
    if (stopped) return
    stopped = true
    clearInterval(timer)
    emit(early)
    try { check(true) } catch (err) { console.warn('[Achievements]', err?.message || err) }
  }
}

function mergeFiles(a, b) {
  const seen = new Set(a.map((f) => path.normalize(f.file).toLowerCase()))
  return [...a, ...b.filter((f) => !seen.has(path.normalize(f.file).toLowerCase()))]
}

/** Подпись файла: время изменения и размер */
function sigOf(f) {
  try { const st = fs.statSync(f); return `${st.mtimeMs}:${st.size}` } catch { return '' }
}

/**
 * appid игры Steam по файлам эмулятора в папке игры — для игр, чей appid лаунчер ещё не знает
 * (страницу игры в каталоге не открывали): steam_appid.txt (Goldberg, CODEX и др.),
 * steam_settings/steam_appid.txt, AppId= в steam_emu.ini / codex.ini / rune.ini / cream_api.ini,
 * RealAppId= в OnlineFix.ini. 0 — не нашли.
 */
function appIdFromGameDir(gameDir) {
  if (!gameDir) return 0
  let markers = []
  try { markers = require('./crackCheck.cjs').scan(gameDir).markers } catch { return 0 }
  const candidates = []
  for (const m of markers) {
    const base = path.basename(m).toLowerCase()
    if (base === 'steam_settings') candidates.push(path.join(m, 'steam_appid.txt'))
    else candidates.push(m)
  }
  for (const file of candidates) {
    const base = path.basename(file).toLowerCase()
    let text = ''
    try { if (fs.statSync(file).size > 256 * 1024) continue; text = fs.readFileSync(file, 'utf8') } catch { continue }
    let m = null
    if (base === 'steam_appid.txt') m = /^\s*(\d{1,10})\b/.exec(text.replace(/^﻿/, ''))
    else if (/^onlinefix(64)?\.ini$/.test(base)) m = /^\s*RealAppId\s*=\s*(\d+)/im.exec(text)
    else if (/\.ini$/.test(base)) m = /^\s*app_?id\s*=\s*(\d+)/im.exec(text)
    const id = m ? Number(m[1]) : 0
    if (id > 0 && id !== 480) return id // 480 — Spacewar, заглушка кряков
  }
  return 0
}

module.exports = { findFiles, read, watch, appIdFromGameDir, PARSERS, hexLE32 }
