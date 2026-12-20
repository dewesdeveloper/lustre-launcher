#!/usr/bin/env node
/**
 * Деплой web-версии на сервер статикой.
 *
 * Собирает dist-web и передаёт файлы ограниченной команде SSH.
 *
 * Переменные окружения (по умолчанию — production):
 *   WEB_SSH       — ssh-подключение, например deploy@example.com (обязательно; можно задать
 *                   в scripts/deploy.local.json: { "ssh": "…" } — файл не коммитится)
 *   WEB_SSH_KEY   — путь к ключу  (default: ~/.ssh/lustre_publish_202612)
 *   WEB_SKIP_BUILD=1 — не запускать сборку (использовать готовый dist-web)
 *
 * Требования на машине: ssh (OpenSSH) и tar (есть в Windows 10+).
 */
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let localCfg = {};
try { localCfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'deploy.local.json'), 'utf8')); } catch { /* нет файла */ }
const SSH = process.env.WEB_SSH || localCfg.ssh;
if (!SSH) {
  console.error('Не задан сервер: WEB_SSH=user@host или scripts/deploy.local.json { "ssh": "user@host" }');
  process.exit(1);
}
const KEY = process.env.WEB_SSH_KEY || path.join(os.homedir(), '.ssh', 'lustre_publish_202612');
if (process.env.WEB_DIR && process.env.WEB_DIR !== '/var/www/lustre') throw Error('Unsupported WEB_DIR');

function sh(cmd, args) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  // На Windows npm — это npm.cmd: без shell spawnSync его не находит
  const useShell = process.platform === 'win32' && /npm$/.test(cmd);
  execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT, shell: useShell });
}

// 1. Сборка
if (process.env.WEB_SKIP_BUILD !== '1') {
  sh('npm', ['run', 'build:web']);
}

if (!fs.existsSync(path.join(ROOT, 'dist-web', 'index.html'))) {
  console.error('dist-web/index.html не найден — сборка не удалась?');
  process.exit(1);
}

require('./restricted-upload.cjs')({ ssh: SSH, key: KEY }, 'web', path.join(ROOT, 'dist-web'), ['.']);
