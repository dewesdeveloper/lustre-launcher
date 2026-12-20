#!/usr/bin/env node
// Состояние облачных сохранений на этом ПК (electron/cloudSaveState.cjs): файл в userData,
// разовый перенос из localStorage, только известные поля.
// Запуск: node scripts/dev/cloud-save-state-test.cjs  (код выхода 1 — есть ошибки)
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const assert = require('node:assert/strict')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lustre-cs-state-'))
const origLoad = Module._load
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => dir } }
  return origLoad.call(this, req, ...rest)
}
const st = require('../../electron/cloudSaveState.cjs')
const file = path.join(dir, 'cloud-saves-state.json')
try {
  assert.deepEqual(st.get(5), {})
  assert.equal(st.migrated(), false)

  // перенос: старые записи и счётчик подсказки, мусор отбрасывается
  const n = st.importLegacy({
    5: { override: 'C:\\Saves', auto: false, fingerprint: 'abc', versionId: 7, syncedAt: 1700000000000, evil: 'x' },
    6: { auto: 'yes' },          // неверный тип — пусто, не переносится
    'abc': { auto: true },       // не id
  }, { last: 1700000000000, count: 2 })
  assert.equal(n, 1)
  assert.deepEqual(st.get(5), { override: 'C:\\Saves', auto: false, fingerprint: 'abc', versionId: 7, syncedAt: 1700000000000 })
  assert.deepEqual(st.get(6), {})
  assert.deepEqual(st.getNudge(), { last: 1700000000000, count: 2 })
  assert.equal(st.migrated(), true)
  // повторный перенос ничего не перезаписывает
  assert.equal(st.importLegacy({ 5: { auto: true } }, { count: 0 }), 0)
  assert.equal(st.get(5).auto, false)

  // изменение: null удаляет поле, неизвестные поля не пишутся
  assert.deepEqual(st.set(5, { fingerprint: null, override: null, hack: 1 }), { auto: false, versionId: 7, syncedAt: 1700000000000 })
  st.set(9, { auto: true })
  // данные на диске и переживают перезапуск
  st._reset()
  const disk = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(Object.keys(disk.games).sort(), ['5', '9'])
  assert.equal(st.get(9).auto, true)
  assert.equal(st.migrated(), true)

  // забыть игру; пустое состояние не хранится
  assert.equal(st.forget(9), true)
  assert.equal(st.forget(9), false)
  st.set(5, { auto: null, versionId: null, syncedAt: null })
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).games), [])

  // неверный id и слишком длинный путь
  assert.deepEqual(st.set(-1, { auto: true }), {})
  assert.deepEqual(st.set(3, { override: 'x'.repeat(5000) }), {})
  st.setNudge({ last: 'soon', count: 3 })
  assert.deepEqual(st.getNudge(), { count: 3 })
  assert.equal(fs.existsSync(file + '.tmp'), false)
  console.log('OK')
} finally {
  Module._load = origLoad
  fs.rmSync(dir, { recursive: true, force: true })
}
