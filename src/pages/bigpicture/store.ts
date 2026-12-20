// Включён ли режим Big Picture. Модуль крошечный и грузится сразу (кнопка в шапке, MainLayout),
// а сам интерфейс режима — отдельным файлом только при первом входе.
import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();
const emit = () => { for (const fn of listeners) fn(); };

type Bridge = { setFullScreen?: (on: boolean) => Promise<boolean> };
const bridge = () => (window as { electron?: Bridge }).electron;

/** Окно во весь экран: в лаунчере — средствами Electron (Esc не выкидывает из режима), на сайте — Fullscreen API */
function fullscreen(on: boolean) {
  const b = bridge();
  if (b?.setFullScreen) { void b.setFullScreen(on).catch(() => {}); return; }
  try {
    if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
    if (!on && document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  } catch { /* браузер не дал — режим работает и в окне */ }
}

export function openBigPicture() {
  if (open) return;
  open = true;
  fullscreen(true);
  emit();
}

export function closeBigPicture() {
  if (!open) return;
  open = false;
  fullscreen(false);
  emit();
}

export const isBigPictureOpen = () => open;

// Переход маршрута, который делает сам режим (загрузка игры через страницу под слоем), —
// не повод выходить из режима; любой другой переход открывает страницу в обычном интерфейсе
let bpNavigation = false;
export function markBpNavigation() {
  bpNavigation = true;
  // путь не сменился (страница этой игры уже открыта) — флаг не должен ждать чужого перехода
  window.setTimeout(() => { bpNavigation = false; }, 1500);
}
export function consumeBpNavigation(): boolean {
  const v = bpNavigation;
  bpNavigation = false;
  return v;
}

export function useBigPictureOpen(): boolean {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => open,
  );
}
