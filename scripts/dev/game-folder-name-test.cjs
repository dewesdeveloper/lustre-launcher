#!/usr/bin/env node
// Папка новой установки называется латиницей: часть игр падает, если в пути есть другие буквы.
// Запуск: node scripts/dev/game-folder-name-test.cjs [файл с названиями, по одному в строке]
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const installer = require('../../electron/installer.cjs')
const { gameFolderName, sanitizeName } = installer

const cases = {
  'God of War Рагнарёк': 'God of War Ragnarek',
  'Ведьмак 3: Дикая Охота': 'Vedmak 3 Dikaya Okhota',
  'ЩИТ': 'SHCHIT',
  'НОЧЬ Школы': 'NOCH Shkoly',
  'Мой': 'Moy', // «й» из двух знаков (и + бреве)
  'Assassin’s Creed® Valhalla™': "Assassin's Creed Valhalla",
  'Pokémon – Łódź': 'Pokemon - Lodz',
  'NieR：Automata': 'NieRAutomata',
  '東方紅魔郷': 'Game',
  '東方 Touhou 6': 'Touhou 6',
  'Con': 'Con Game',
  '': 'Game',
  // латиница не меняется: у обычных игр имя папки прежнее
  'Happy.Endings.rar': 'Happy Endings',
  'Mile High Club v2026 12 05': 'Mile High Club v2026 12 05',
}
for (const [name, want] of Object.entries(cases)) assert.equal(gameFolderName(name), want, name)

const check = (name) => {
  const f = gameFolderName(name)
  assert.match(f, /^[\x20-\x7e]{1,105}$/, name)
  assert.doesNotMatch(f, /[<>:"/\\|?*]|[ .]$|^ /, name)
  assert.equal(gameFolderName(f), f, `повторно: ${name}`)
  return f
}
Object.keys(cases).forEach(check)
if (process.argv[2]) {
  const names = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter(Boolean)
  const changed = names.filter((n) => check(n) !== sanitizeName(n))
  const noName = names.filter((n) => gameFolderName(n) === 'Game')
  console.log(`названий: ${names.length}, имя папки изменится у ${changed.length}, останется «Game» у ${noName.length}`)
  for (const n of changed.slice(0, 12)) console.log(`  ${n} -> ${gameFolderName(n)}`)
  if (noName.length) console.log('  без латиницы:', noName.slice(0, 5).join(' | '))
}

// Перенос готовой игры: папка латиницей, файл запуска находится по прежнему названию
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lustre-foldername-'))
;(async () => {
  const name = 'Ведьмак'
  const src = path.join(root, 'раздача')
  fs.mkdirSync(src)
  fs.writeFileSync(path.join(src, 'Ведьмак.exe'), 'x'.repeat(5000))
  fs.writeFileSync(path.join(src, 'other.exe'), 'x')
  const dest = await installer.moveFolder(src, path.join(root, 'Games'), gameFolderName(name))
  assert.equal(dest, path.join(root, 'Games', 'Vedmak'))
  assert.equal(installer.rankGameExecutable(dest, name), path.join(dest, 'Ведьмак.exe'))
  assert.equal(installer.uniqueDest(dest), `${dest} (2)`)
  console.log('OK')
})().catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => fs.rmSync(root, { recursive: true, force: true }))
