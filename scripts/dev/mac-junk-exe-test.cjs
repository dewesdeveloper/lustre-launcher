#!/usr/bin/env node
// Архив, собранный на Mac: рядом с игрой лежит __MACOSX с файлами ._имя — файлом запуска должен
// выбираться exe самой игры, а не его «двойник».
// Запуск: node scripts/dev/mac-junk-exe-test.cjs  (код выхода 1 — есть ошибки)
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const installer = require('../../electron/installer.cjs')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lustre-macjunk-'))
const put = (rel, size = 1) => {
  const f = path.join(root, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, 'x'.repeat(size))
  return f
}
try {
  const game = put('catwitch/CatWitch.exe', 5000)
  put('catwitch/UnityPlayer.dll')
  put('catwitch/CatWitch_Data/app.info')
  const junk = put('__MACOSX/catwitch/._CatWitch.exe')
  put('__MACOSX/catwitch/._UnityPlayer.dll')
  put('__MACOSX/catwitch/._CatWitch_Data')
  put('__MACOSX/._catwitch')

  assert.equal(installer.rankGameExecutable(root, 'CatWitch'), game)
  assert.equal(installer.detectInstall(root).exePath, game)
  assert.equal(installer.detectInstall(root).gameFolder, path.join(root, 'catwitch'))
  // сохранённый неверный файл запуска считается непригодным — launch-game выберет его заново
  assert.equal(installer.isLaunchTarget(junk), false)
  assert.equal(installer.isLaunchTarget(game), true)
  // корень игры поднимается наверх, и после этого тоже выбирается она
  assert.equal(installer.hoistGameRoot(root, installer.findGameRootFromExe(game)), true)
  assert.equal(installer.rankGameExecutable(root, 'CatWitch'), path.join(root, 'CatWitch.exe'))
  console.log('OK')
} finally {
  fs.rmSync(root, { recursive: true, force: true })
}
