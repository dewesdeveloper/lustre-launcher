#!/usr/bin/env node
// God of War: рядом с GoW.exe лежит exec/crs-uploader.exe (отправка отчётов о сбоях) — файлом
// запуска должна выбираться игра, а сохранённый ранее crs-uploader считаться непригодным.
// Запуск: node scripts/dev/crash-tool-exe-test.cjs  (код выхода 1 — есть ошибки)
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const installer = require('../../electron/installer.cjs')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lustre-crashtool-'))
const put = (rel, size = 1) => {
  const f = path.join(root, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, 'x'.repeat(size))
  return f
}
try {
  const game = put('GoW.exe', 5000)
  const uploader = put('exec/crs-uploader.exe', 500)
  put('exec/crs-handler.exe', 900)
  put('exec/data.bin')
  put('Uninstall/unins000.exe')
  put('Win_7_&_8.1_Fix/dxvk-1.10/GoW.exe', 4900)
  put('Win_7_&_8.1_Fix/dxvk-async-1.10/GoW.exe', 4900)

  assert.equal(installer.rankGameExecutable(root, '[dixen18] God of War'), game)
  assert.equal(installer.rankGameExecutable(root, 'God of War'), game)
  assert.equal(installer.isLaunchTarget(uploader), false)
  assert.equal(installer.isLaunchTarget(game), true)
  // похожие имена игр не отсекаются
  assert.equal(installer.isGameExe('C:/g/CrSim.exe'), true)
  assert.equal(installer.isGameExe('C:/g/Uploader.exe'), true)
  console.log('OK')
} finally {
  fs.rmSync(root, { recursive: true, force: true })
}
