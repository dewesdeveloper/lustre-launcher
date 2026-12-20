// Учёт времени игры (порт process-watcher из Hydra, упрощённый для Windows):
// после запуска игры поллинг процессов; пока процесс жив — playtimeMs растёт в реестре
const { spawn, execFile } = require('node:child_process')
const path = require('node:path')
const { loadRegistry, saveRegistry, isGameExe, isLaunchScript } = require('./installer.cjs')

const TICK_MS = 15000
// Больше этого за одну проверку не засчитываем: пропуск проверок (сон ПК, зависание) — не игра
const MAX_TICK_DELTA_MS = 60000
const tracked = new Map()
let scanExternal = null
let scanEvery = 0
let cycle = 0
let ticking = false
let suspended = false
const listeners = new Set()

// Имена exe, которые носят разные игры (RPG Maker / NW.js, лаунчеры-обёртки): по одному имени
// их не отличить — такую игру проверяем только по пути
const GENERIC_EXE = new Set([
  'game.exe', 'launcher.exe', 'start.exe', 'play.exe', 'nw.exe', 'run.exe', 'setup.exe', 'app.exe',
  'main.exe', 'client.exe', 'pythonw.exe', 'python.exe', 'javaw.exe', 'java.exe', 'cmd.exe', 'conhost.exe',
  'unitycrashhandler64.exe', 'unitycrashhandler32.exe', 'crashreporter.exe',
])
const isGenericExe = (base) => !base || GENERIC_EXE.has(String(base).toLowerCase())

// Папка игры как префикс пути: «d:\games\far cry 3» не должна совпадать с «d:\games\far cry 3 blood dragon»
const dirPrefix = (dir) => (dir ? dir.replace(/[\\/]+$/, '') + path.sep : '')

// Начать следить за игрой (вызывается после успешного запуска); onExit — вызовется, когда процесс исчезнет
function track(entry, onExit) {
  if (!entry?.id || !entry?.exePath) return
  // Игра запускается скриптом (Start.bat): сам скрипт — это cmd.exe, который тут же закрывается.
  // Следим за процессами из папки игры, а когда найдём exe игры, дальше проверяем его по имени.
  const script = isLaunchScript(entry.exePath)
  const installPath = entry.installPath || (script ? path.dirname(entry.exePath) : '')
  tracked.set(entry.id, {
    id: entry.id,
    catalogId: Number(entry.catalogId) || 0,
    name: entry.name || '',
    exePath: String(entry.exePath).toLowerCase(),
    exeBase: script ? '' : path.basename(entry.exePath).toLowerCase(),
    installPath: dirPrefix(installPath ? String(installPath).toLowerCase() : ''),
    script,
    last: Date.now(),
    onExit: typeof onExit === 'function' ? onExit : null,
  })
}

// Подписка на начисленное время: fn({ id, catalogId, name, deltaMs }) — main.js пересылает его в окно,
// а оттуда оно уходит на сервер. Возвращает отписку.
function onPlaytime(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Сон ПК: пока спит — счёт стоит, после пробуждения отсчёт идёт с момента пробуждения
function suspend() { suspended = true }
function resume() {
  suspended = false
  const now = Date.now()
  for (const g of tracked.values()) g.last = now
}

// Игры, за которыми сейчас идёт учёт (для окна, перезагруженного во время игры)
function runningGames() {
  return [...tracked.values()].map((g) => ({ id: g.id, catalogId: g.catalogId || 0, name: g.name || '' }))
}

// Список процессов с путями берём у одного долгоживущего PowerShell: раньше на каждую проверку
// (раз в 15 секунд, прямо во время игры) запускался новый — ~100 МБ памяти и около секунды
// процессора на запуск. Теперь он поднимается один раз, отвечает на запросы через stdin/stdout
// и закрывается, если его не спрашивали PS_IDLE_MS.
const PS_IDLE_MS = 90_000
const PS_TIMEOUT_MS = 15_000
const PS_END = '__LUSTRE_PS_END__'
let psWorker = null // { child, out, waiting: resolve|null, idleTimer }
let psQueue = Promise.resolve()

function stopPsWorker() {
  const w = psWorker
  psWorker = null
  if (!w) return
  clearTimeout(w.idleTimer)
  try { w.child.kill() } catch { /* уже закрыт */ }
  if (w.waiting) { const done = w.waiting; w.waiting = null; done(null) }
}

function startPsWorker() {
  const script = [
    '$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'while ($null -ne [Console]::In.ReadLine()) {',
    '  $lines = Get-Process | ForEach-Object { $p = $null; try { $p = $_.Path } catch {}; "$($_.ProcessName)|$p" }',
    `  [Console]::Out.Write(($lines -join "\`n") + "\`n${PS_END}\`n"); [Console]::Out.Flush()`,
    '}',
  ].join('\n')
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  })
  const w = { child, out: '', waiting: null, idleTimer: null }
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (d) => {
    w.out += d
    const end = w.out.indexOf(PS_END)
    if (end === -1 || !w.waiting) return
    const text = w.out.slice(0, end)
    w.out = w.out.slice(end + PS_END.length).replace(/^\r?\n/, '')
    const done = w.waiting
    w.waiting = null
    done(text)
  })
  const onGone = () => { if (psWorker === w) stopPsWorker(); else if (w.waiting) { w.waiting(null); w.waiting = null } }
  child.on('error', onGone)
  child.on('exit', onGone)
  child.stdin.on('error', () => { /* процесс закрылся между запросами */ })
  return w
}

function queryPsWorker() {
  return new Promise((resolve) => {
    if (!psWorker) psWorker = startPsWorker()
    const w = psWorker
    clearTimeout(w.idleTimer)
    const timer = setTimeout(() => { if (psWorker === w) stopPsWorker() }, PS_TIMEOUT_MS)
    w.waiting = (text) => {
      clearTimeout(timer)
      if (psWorker === w) w.idleTimer = setTimeout(() => { if (psWorker === w) stopPsWorker() }, PS_IDLE_MS)
      resolve(text)
    }
    try { w.child.stdin.write('list\n') } catch { stopPsWorker() }
  })
}

// Список процессов: "имя|путь" (путь может быть пуст — процесс повышен). Запросы идут по одному.
function listProcesses() {
  const run = psQueue.then(async () => {
    let text = await queryPsWorker()
    if (text === null) text = await queryPsWorker() // PowerShell упал или завис — одна попытка с новым
    return (text || '').split(/\r?\n/).filter(Boolean).map((l) => {
      const i = l.indexOf('|')
      return { name: l.slice(0, i), path: l.slice(i + 1) }
    })
  })
  psQueue = run.catch(() => {})
  return run.catch(() => [])
}

// Только имена запущенных exe — через tasklist: в десятки раз дешевле, чем запуск PowerShell
// (тот при каждом вызове поднимал процесс на ~100 МБ и около секунды процессорного времени).
// Имена в нижнем регистре, с «.exe». null — tasklist недоступен.
function listProcessNames() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, timeout: 10000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err) { resolve(null); return }
      const names = new Set()
      for (const line of String(stdout).split(String.fromCharCode(10))) {
        const m = /^"([^"]+)"/.exec(line)
        if (m) names.add(m[1].toLowerCase())
      }
      resolve(names)
    })
  })
}

function isGameRunning(proc, g) {
  const pPath = (proc.path || '').toLowerCase()
  if (pPath) {
    // процессы из папки игры (лаунчеры-обёртки) тоже считаем
    if (g.installPath && pPath.startsWith(g.installPath)) return true
    return pPath === g.exePath
  }
  // путь недоступен (повышенный процесс) — сверяем имя (ProcessName приходит без «.exe»),
  // но не общее вроде Game.exe: иначе чужая игра с тем же именем продлевала сессию
  return !isGenericExe(g.exeBase) && `${(proc.name || '').toLowerCase()}.exe` === g.exeBase
}

const norm = (p) => String(p || '').toLowerCase().replace(/[\\/]+$/, '')

/**
 * Процесс — установленная игра, запущенная в обход лаунчера (ярлык, exe из папки)?
 * Строже, чем при уже идущем учёте: exe игры или другой exe из её папки, но не утилита
 * (деинсталлятор, обработчик сбоев, redist — isGameExe отсекает их).
 */
function isGameProcess(proc, entry) {
  const exePath = norm(entry.exePath)
  const installPath = norm(entry.installPath)
  const exeBase = path.basename(exePath)
  const pPath = norm(proc.path)
  if (pPath) {
    if (pPath === exePath) return true
    return !!installPath && pPath.startsWith(installPath + path.sep) && isGameExe(pPath)
  }
  return !isGenericExe(exeBase) && `${(proc.name || '').toLowerCase()}.exe` === exeBase
}

const isTracked = (id) => tracked.has(id)

function accumulate(g, now) {
  g.checked = true
  // у каждой игры свой отсчёт: игра, начатая между проверками, не получает чужие секунды
  const deltaMs = Math.max(0, Math.min(now - g.last, MAX_TICK_DELTA_MS))
  g.last = now
  if (!deltaMs) return
  try {
    const list = loadRegistry()
    const entry = list.find((x) => x.id === g.id)
    if (entry) {
      entry.playtimeMs = (entry.playtimeMs || 0) + deltaMs
      entry.lastPlayedAt = now
      saveRegistry(list)
      if (entry.catalogId) g.catalogId = Number(entry.catalogId) || g.catalogId
    }
  } catch (err) {
    // не молчим: так полгода прятался неэкспортированный saveRegistry
    console.warn('[Playtime] не удалось сохранить время игры:', err?.message || err)
  }
  for (const fn of listeners) {
    try { fn({ id: g.id, catalogId: g.catalogId || 0, name: g.name, deltaMs }) } catch { /* окно закрыто */ }
  }
}

// Общий таймер обнаружения игр и проверки уже отслеживаемых процессов.
function startMonitoring(scan, interval) {
  if (scanExternal) return
  scanExternal = scan
  scanEvery = Math.max(1, Math.round(interval / TICK_MS))
  setInterval(() => { void tick().catch(err => console.warn('[Playtime]', err)) }, TICK_MS)
}

async function tick() {
  if (suspended) return
  // проверка может идти дольше интервала (PowerShell) — параллельная вторая дала бы двойной onExit
  if (ticking) return
  ticking = true
  try {
    // Один снимок на цикл, без кеширования между запусками игр.
    const now = Date.now()
    const games = [...tracked.values()]
    const discover = cycle++ % scanEvery === 0
    if (!games.length && !discover) return
    const registry = loadRegistry()
    let names, paths
    const snapshot = {
      names: () => names ??= listProcessNames(),
      paths: () => paths ??= listProcesses(),
    }
    await Promise.all([
      games.length && checkTracked(games, now, registry, snapshot),
      discover && scanExternal(registry, snapshot),
    ])
  } finally {
    ticking = false
  }
}

async function checkTracked(games, now, registry, snapshot) {
  const counts = new Map()
  for (const entry of registry) {
    if (!entry.exePath) continue
    const base = path.basename(String(entry.exePath)).toLowerCase()
    counts.set(base, (counts.get(base) || 0) + 1)
  }
  // Быстрая проверка по имени exe; список процессов с путями (PowerShell) — только если exe игры
  // не видно (игра закрылась или её держит лаунчер-обёртка из той же папки) или имя не уникально
  const names = await snapshot.names()
  for (const g of games) {
    const id = g.id
    if (suspended || g.last > now || tracked.get(id) !== g) continue
    if (names?.has(g.exeBase) && !isGenericExe(g.exeBase) && counts.get(g.exeBase) === 1) {
      accumulate(g, now)
      continue
    }
    const procs = await snapshot.paths()
    // Сбой получения списка процессов не означает завершение игры.
    if (!procs.length || suspended || g.last > now || tracked.get(id) !== g) continue
    const running = procs.filter((p) => isGameRunning(p, g))
    if (running.length) {
      accumulate(g, now)
      // запущено скриптом: запоминаем exe игры из её папки — дальше хватит дешёвой проверки по имени
      if (g.script && !g.exeBase) {
        const exe = running.find((p) => p.path && isGameExe(p.path))
        if (exe) g.exeBase = path.basename(exe.path).toLowerCase()
      }
    } else {
      // Первый общий тик может прийти сразу после запуска, пока загрузчик ещё создаёт процесс.
      if (now - g.last < TICK_MS && !g.checked) continue
      tracked.delete(id)
      if (g.onExit) { try { g.onExit(id) } catch {} }
    }
  }
}

module.exports = { startMonitoring, track, isTracked, listProcesses, listProcessNames, isGameProcess, onPlaytime, suspend, resume, runningGames, isGenericExe }
