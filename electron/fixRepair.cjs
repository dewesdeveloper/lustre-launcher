// fixRepair.cjs — папка «Fix Repair» в раздачах «по сети» (OnlineFix и сборки на её основе).
// В ней архив (обычно под паролем online-fix.me) с исправленным фиксом, который по инструкции
// раздачи нужно распаковать в папку с игрой с заменой файлов. Лаунчер ставил только основной
// архив, а этот архив не трогал вовсе — игра оставалась со старым или нерабочим фиксом.
const fs = require('node:fs')
const path = require('node:path')
const { extractArchive } = require('./installer.cjs')

const FIX_DIR_RE = /^fix[ _.-]*repair$/i
const ARCHIVE_RE = /\.(rar|zip|7z)$/i
const isVolumeTail = (name) => /\.part0*([2-9]|\d{2,})\.rar$/i.test(name) // вторые и дальше части многотомного rar

/** Папки «Fix Repair» в раздаче и в папке игры (до глубины 2, включая _extras) */
function findFixDirs(roots) {
  const found = new Map()
  const walk = (dir, depth) => {
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.lustre')) continue
      const full = path.join(dir, e.name)
      if (FIX_DIR_RE.test(e.name)) found.set(path.resolve(full).toLowerCase(), full)
      else if (depth < 2) walk(full, depth + 1)
    }
  }
  for (const r of roots) if (r) walk(r, 0)
  return [...found.values()]
}

/**
 * Куда класть фикс: файлы фикса повторяют структуру корня игры (Phasmophobia_Data\…, Game\Binaries\…).
 * Берём папку exe или её родителей до папки игры — первую, где уже есть все верхние папки фикса.
 */
function pickTarget(fixRoot, installPath, exePath) {
  const dirs = fs.readdirSync(fixRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  const stop = path.resolve(installPath).toLowerCase()
  let cur = exePath ? path.dirname(exePath) : installPath
  const candidates = []
  for (;;) {
    candidates.push(cur)
    if (path.resolve(cur).toLowerCase() === stop) break
    const up = path.dirname(cur)
    if (up === cur || !path.resolve(up).toLowerCase().startsWith(stop)) break
    cur = up
  }
  if (!dirs.length) return candidates[0]
  return candidates.find((c) => dirs.every((d) => fs.existsSync(path.join(c, d)))) || null
}

/** Копирует содержимое src поверх dst (с заменой файлов) */
function copyOver(src, dst) {
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, e.name)
    const to = path.join(dst, e.name)
    if (e.isDirectory()) { fs.mkdirSync(to, { recursive: true }); copyOver(from, to) } else fs.copyFileSync(from, to)
  }
}

/**
 * Ставит фиксы из папок «Fix Repair». Ошибка одного фикса не ломает установку игры — она
 * возвращается в списке, игрок сможет поставить фикс вручную.
 * @returns {Promise<{ applied: string[], failed: { name: string, error: string }[] }>}
 */
async function applyFixRepair({ installPath, exePath, roots }) {
  const applied = []
  const failed = []
  for (const dir of findFixDirs(roots)) {
    let files = []
    try { files = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name) } catch { continue }
    const archives = files.filter((n) => ARCHIVE_RE.test(n) && !isVolumeTail(n))
    const stage = path.join(installPath, `.lustre-fix-${Date.now()}`)
    try {
      fs.mkdirSync(stage, { recursive: true })
      if (archives.length) {
        for (const a of archives) await extractArchive(path.join(dir, a), stage)
      } else {
        copyOver(dir, stage) // фикс лежит файлами, без архива
      }
      const target = pickTarget(stage, installPath, exePath)
      if (!target) throw new Error('не нашлась папка игры с такой структурой')
      copyOver(stage, target)
      applied.push(path.basename(dir))
      console.log('[Install] фикс из', dir, '→', target)
    } catch (err) {
      failed.push({ name: path.basename(dir), error: err?.message || String(err) })
      console.warn('[Install] фикс не установлен:', dir, err?.message || err)
    } finally {
      fs.rmSync(stage, { recursive: true, force: true })
    }
  }
  return { applied, failed }
}

module.exports = { applyFixRepair, findFixDirs, pickTarget }
