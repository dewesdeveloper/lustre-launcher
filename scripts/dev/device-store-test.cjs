#!/usr/bin/env node
// Данные об этом ПК (electron/deviceStore.cjs): файл в userData, разовый перенос из localStorage,
// только разрешённые ключи; списки ключей в electron и в src/utils/deviceStorage.ts совпадают.
// Запуск: node scripts/dev/device-store-test.cjs  (код выхода 1 — есть ошибки)
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const assert = require('node:assert/strict')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lustre-device-store-'))
const origLoad = Module._load
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => dir } }
  return origLoad.call(this, req, ...rest)
}
const ds = require('../../electron/deviceStore.cjs')
const file = path.join(dir, 'device-state.json')
try {
  // списки ключей совпадают
  const listOf = (src, name) => [...(src.match(new RegExp(`const ${name} = [^\\]]*\\]`))[0].matchAll(/'([^']+)'/g))].map((m) => m[1]).sort()
  const main = fs.readFileSync(path.join(__dirname, '../../electron/deviceStore.cjs'), 'utf8')
  const page = fs.readFileSync(path.join(__dirname, '../../src/utils/deviceStorage.ts'), 'utf8')
  assert.deepEqual(listOf(page, 'KEYS'), listOf(main.replace('new Set([', '['), 'KEYS'))
  assert.deepEqual(listOf(page, 'PREFIXES'), listOf(main, 'PREFIXES'))

  assert.equal(ds.getItem('lustre_auto_install'), null)
  assert.equal(ds.migrated(), false)
  const n = ds.importLegacy({
    lustre_torrent_hashes: '{"12":[{"h":"abc","label":"x","at":1}]}',
    'lh_overlay_notes:77': 'заметка',
    token: 'secret',                // чужой ключ — не переносится
    'lh_overlay_notes:': 'x',       // префикс без id
    lustre_auto_install: 5,         // не строка
  })
  assert.equal(n, 2)
  assert.equal(ds.getItem('lh_overlay_notes:77'), 'заметка')
  assert.equal(ds.getItem('token'), null)
  assert.equal(ds.importLegacy({ lustre_auto_install: '[1]' }), 0) // второй раз — ничего
  assert.equal(ds.getItem('lustre_auto_install'), null)

  assert.equal(ds.setItem('lustre_auto_install', '[3,4]'), true)
  assert.equal(ds.setItem('token', 'x'), false)
  assert.equal(ds.setItem('lustre_remote_downloads', 0), false)
  assert.equal(ds.setItem('lh_overlay_notes:1', 'x'.repeat(600 * 1024)), false)
  assert.equal(ds.removeItem('lustre_torrent_hashes'), true)

  ds._reset()
  const disk = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(Object.keys(disk.values).sort(), ['lh_overlay_notes:77', 'lustre_auto_install'])
  assert.equal(ds.getItem('lustre_auto_install'), '[3,4]')
  assert.equal(ds.migrated(), true)
  assert.equal(fs.existsSync(file + '.tmp'), false)
  console.log('OK')
} finally {
  Module._load = origLoad
  fs.rmSync(dir, { recursive: true, force: true })
}
