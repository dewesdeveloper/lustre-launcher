#!/usr/bin/env node
// Распознавание «нужна японская локаль» в тексте раздачи (src/utils/japanLocale.ts).
// Запуск (Node 22.18+, типы TypeScript он убирает сам): node scripts/dev/japan-locale-test.cjs
const path = require('node:path')
const { needsJapanLocale } = require(path.join(__dirname, '..', '..', 'src', 'utils', 'japanLocale.ts'))

const cases = [
  ['Таблетка: Не требуется\nДля запуска может потребоваться японская локаль.', true],
  ['используйте японскую локаль', true],
  ['Игра не запускается без японской локали', true],
  ['Без японской локали игра не запустится', true],
  ['Requires Japanese locale', true],
  ['Есть японская локализация', false],
  ['Японской локали не требуется', false],
  ['Японская локаль не нужна', false],
  ['Игра работает без японской локали', false],
  ['No Japanese locale needed', false],
  ['Does not require Japanese locale', false],
  ['', false],
]
let bad = 0
const check = (src, want) => { if (needsJapanLocale(src) !== want) { bad++; console.error('НЕ ТАК:', JSON.stringify(src), '— ожидалось', want) } }
for (const [description, want] of cases) check({ description }, want)
check({ extras: [{ title: 'Локаль', url: 'https://example.org/japan-locale.html' }] }, true)
check({ extras: [{ title: 'Русификатор', url: 'https://example.org/rus.zip' }] }, false)
check(null, false)
console.log(bad ? `ошибок: ${bad}` : 'japan-locale: ок')
process.exit(bad ? 1 : 0)
