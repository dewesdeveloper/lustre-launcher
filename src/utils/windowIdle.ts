// Окно лаунчера без фокуса. Chromium притормаживает только скрытые и свёрнутые окна, а окно,
// которое видно на экране за другой программой, продолжает рисовать анимации с частотой
// монитора: бегущие строки, пульсации, фоновое видео с размытием. Видеокарта занята, и в
// играх и других программах падает FPS.
//
// Пока у окна нет фокуса: CSS-анимации стоят на паузе (index.css, :root[data-app-idle]),
// декоративные видео (зацикленные и без звука: фон лаунчера, обложки магазина) остановлены.
// Видео со звуком и видео звонков не трогаем: их могут смотреть на втором мониторе.

import { watchGameActivity } from './poll';

// Не удерживаем удалённые при смене страницы видео до следующего фокуса.
const paused = new WeakSet<HTMLVideoElement>();

function syncVideo(v: HTMLVideoElement) {
  const root = document.documentElement;
  const idle = root.dataset.appIdle === '1';
  const frozen = (root.hasAttribute('data-game-active') || root.hasAttribute('data-call-expanded')) && v.hasAttribute('data-game-decor');
  if ((idle || frozen) && v.loop && v.muted && !v.controls && !v.srcObject && !v.dataset.keepPlaying) {
    if (!v.paused) {
      paused.add(v);
      v.pause();
    }
  } else if (paused.delete(v) && v.isConnected && v.paused) {
    void v.play().catch(() => {});
  }
}

function syncVideos() {
  document.querySelectorAll('video').forEach(syncVideo);
}

let activeCalls = 0;
let expandedCalls = 0;
export function trackCallWindow(expanded: boolean) {
  const root = document.documentElement;
  root.toggleAttribute('data-call-active', ++activeCalls > 0);
  if (expanded && ++expandedCalls === 1) {
    root.toggleAttribute('data-call-expanded', true);
    syncVideos();
  }
  return () => {
    root.toggleAttribute('data-call-active', --activeCalls > 0);
    if (expanded && --expandedCalls === 0) {
      root.removeAttribute('data-call-expanded');
      syncVideos();
    }
  };
}

/** Включить экономию для окна без фокуса. Окно уведомлений оверлея фокуса не получает — ему не нужно. */
export function initWindowIdle() {
  if (/^#?\/overlay-toasts/.test(window.location.hash) || window.location.pathname.startsWith('/overlay-toasts')) return;
  const root = document.documentElement;
  const sync = () => {
    const idle = document.hidden || !document.hasFocus();
    if (idle === (root.dataset.appIdle === '1')) return;
    if (idle) root.dataset.appIdle = '1';
    else delete root.dataset.appIdle;
    root.classList.toggle('fx-paused', idle);
    root.toggleAttribute('data-decor-quiet', idle);
    syncVideos();
  };
  watchGameActivity(active => {
    root.toggleAttribute('data-game-active', active);
    syncVideos();
  });
  // При пропущенном focus восстанавливаем эффекты на первом вводе.
  // В активном окне не опрашиваем hasFocus на каждом движении.
  const resume = () => { if (root.dataset.appIdle === '1') sync(); };
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(event, resume, { passive: true, capture: true });
  }
  window.addEventListener('blur', sync);
  window.addEventListener('focus', sync);
  document.addEventListener('visibilitychange', sync);
  // видео, начавшее играть уже без фокуса (сменилась страница), тоже ставим на паузу
  document.addEventListener('play', (e) => {
    const v = e.target;
    if (v instanceof HTMLVideoElement) syncVideo(v);
  }, true);
  sync();
}
