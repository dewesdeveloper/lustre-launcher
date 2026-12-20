'use strict'
// Запуск игры «как на японской Windows». Старые японские игры читают тексты и имена файлов в
// кодировке системы: на русской Windows вместо японского — каракули, а часть игр не запускается.
// Менять язык всей Windows не нужно: Locale Remulator (vendor/locale-remulator, LGPL-3.0) подменяет
// кодовую страницу 932 и язык ja-JP только для процесса игры. Ничего не устанавливает.
//
// Нужна ли локаль, рендерер узнаёт из описания раздачи (src/utils/japanLocale.ts) и сообщает при
// начале загрузки; выбор игрока на странице игры важнее.

const { app } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const installer = require('./installer.cjs')
const { runPs } = require('./powershell.cjs')
const { listProcessNames, listProcesses } = require('./process-watcher.cjs')

// профиль в LRConfig.xml, который пишем сами: у готового конфига GUID случайный
const PROFILE = '6c757374-7265-4a50-8a50-000000000932'
const CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<LRConfig>
  <Profiles Type="1.6.0">
    <Profile Name="Run in Japanese" Guid="${PROFILE}">
      <Location>ja-JP</Location>
      <CodePage>932</CodePage>
      <LCID>1041</LCID>
      <TimeZone>Tokyo Standard Time</TimeZone>
      <Bias>540</Bias>
      <RunAsAdmin>false</RunAsAdmin>
      <HookIME>false</HookIME>
      <HookLCID>true</HookLCID>
    </Profile>
  </Profiles>
</LRConfig>
`
const FILES = ['LRProc.exe', 'LRHookx32.dll', 'LRHookx64.dll', 'LRSubMenus.dll']

const bundledDir = () => path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'), 'vendor', 'locale-remulator')

/**
 * Папка, из которой запускается LRProc: копия в данных лаунчера. Из папки программы нельзя —
 * загруженная в игру DLL не дала бы установить обновление лаунчера, пока игра открыта.
 * null — файлов нет (например, их удалил антивирус).
 */
function toolDir() {
  const from = bundledDir()
  const to = path.join(app.getPath('userData'), 'locale-remulator')
  try {
    fs.mkdirSync(to, { recursive: true })
    for (const f of FILES) {
      const src = path.join(from, f)
      const dst = path.join(to, f)
      const a = fs.statSync(src)
      let same = false
      try { const b = fs.statSync(dst); same = b.size === a.size && b.mtimeMs >= a.mtimeMs } catch { /* ещё нет */ }
      if (same) continue
      try { fs.copyFileSync(src, dst) } catch (err) { if (!fs.existsSync(dst)) throw err /* занята игрой — прежняя подойдёт */ }
    }
    const cfg = path.join(to, 'LRConfig.xml')
    let cur = ''
    try { cur = fs.readFileSync(cfg, 'utf8') } catch { /* ещё нет */ }
    if (cur !== CONFIG) fs.writeFileSync(cfg, CONFIG)
    return to
  } catch (err) {
    console.warn('[JapanLocale] файлы недоступны:', err?.message || err)
    return null
  }
}

const isAscii = (s) => /^[\x20-\x7e]*$/.test(s)
let shortDir = ''
/**
 * Та же папка путём без кириллицы: из C:\\Users\\Игрок\\… 32-битные игры с локалью не запускаются
 * (путь к DLL передаётся в ANSI). Берём короткое имя Windows (8.3); null — не вышло.
 */
async function launchDir() {
  const dir = toolDir()
  if (!dir || isAscii(dir)) return dir
  if (!shortDir) {
    const out = await runPs(`(New-Object -ComObject Scripting.FileSystemObject).GetFolder(${q(dir)}).ShortPath`)
    if (out && isAscii(out) && fs.existsSync(path.join(out, 'LRProc.exe'))) shortDir = out
    else console.warn('[JapanLocale] у папки нет короткого имени:', dir)
  }
  return shortDir || null
}

// --- нужна ли локаль игре каталога: { [catalogId]: true|false } ---
const hintsFile = () => path.join(app.getPath('userData'), 'japan-locale.json')
function loadHints() {
  try { return JSON.parse(fs.readFileSync(hintsFile(), 'utf8')) || {} } catch { return {} }
}
/** onlyNew — не заменять то, что узнали при скачивании конкретной раздачи */
function rememberHint(catalogId, needs, { onlyNew = false } = {}) {
  const id = Number(catalogId) || 0
  if (id <= 0 || typeof needs !== 'boolean') return
  const all = loadHints()
  if (all[id] === needs || (onlyNew && id in all) || (!needs && !(id in all))) return
  all[id] = needs
  try { fs.writeFileSync(hintsFile(), JSON.stringify(all)) } catch { /* не критично */ }
}

const supported = (entry) => process.platform === 'win32' && /\.exe$/i.test(entry?.exePath || '')

/** Запускать ли игру с японской локалью: выбор игрока, а без него — описание раздачи */
function wants(entry, hints = loadHints()) {
  if (!supported(entry)) return false
  if (typeof entry.japanLocale === 'boolean') return entry.japanLocale
  return hints[Number(entry.catalogId) || 0] === true
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`

// Игра требует прав администратора: LRProc запускаем с ними же (Windows спросит разрешение)
async function startElevated(exe, args, cwd) {
  const out = await runPs([
    'try {',
    '$i = New-Object System.Diagnostics.ProcessStartInfo',
    `$i.FileName = ${q(exe)}; $i.Arguments = ${q(args)}; $i.WorkingDirectory = ${q(cwd)}; $i.UseShellExecute = $true; $i.Verb = 'runas'`,
    '$p = [System.Diagnostics.Process]::Start($i); if ($p) { [void]$p.WaitForExit(15000) }; Write-Output "OK" }',
    'catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; Write-Output ("FAIL:" + $e.NativeErrorCode) }',
  ].join('\n'), 180000)
  if (/FAIL:1223/.test(out || '')) return { cancelled: true }
  return /OK/.test(out || '') ? { ok: true } : { error: out || 'нет ответа' }
}

function start(exe, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(exe, args, { cwd, stdio: 'ignore' })
    const timer = setTimeout(() => resolve({ ok: true }), 15000)
    child.on('error', (err) => { clearTimeout(timer); resolve({ error: err.message }) })
    child.on('exit', () => { clearTimeout(timer); resolve({ ok: true }) })
  })
}

/**
 * Запустить exe с японской локалью. { ok } — процесс игры появился; { cancelled } — игрок отказал
 * в правах администратора; { error } — не вышло, игру нужно запустить обычным способом.
 * LRProc всегда завершается с кодом 0, поэтому успех проверяем по списку процессов.
 */
async function launch(exePath) {
  const dir = await launchDir()
  if (!dir) return { error: 'файлы Locale Remulator недоступны' }
  const lr = path.join(dir, 'LRProc.exe')
  const cwd = path.dirname(exePath)
  const res = installer.installerNeedsAdmin(exePath)
    ? await startElevated(lr, `${PROFILE} "${exePath}"`, cwd)
    : await start(lr, [PROFILE, exePath], cwd)
  if (!res.ok) return res
  const names = await listProcessNames()
  if (!names || names.has(path.basename(exePath).toLowerCase())) return { ok: true }
  // exe мог быть запускалкой: передал управление другому exe из своей папки и закрылся
  const dirPrefix = cwd.toLowerCase().replace(/[\\/]+$/, '') + path.sep
  if ((await listProcesses()).some((p) => (p.path || '').toLowerCase().startsWith(dirPrefix))) return { ok: true }
  return { error: 'процесс игры не появился' }
}

/** Цель ярлыка: LRProc с игрой в аргументах. null — обычный ярлык */
async function shortcutTarget(entry) {
  const dir = wants(entry) ? await launchDir() : null
  return dir ? { target: path.join(dir, 'LRProc.exe'), args: `${PROFILE} "${entry.exePath}"` } : null
}

module.exports = { launch, wants, supported, loadHints, rememberHint, shortcutTarget }
