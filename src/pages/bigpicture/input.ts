// Ввод Big Picture: геймпад (Gamepad API, стандартная раскладка Xbox) и клавиатура сводятся
// к одним действиям. Геймпад опрашивается только пока режим открыт, окно в фокусе и видно,
// а игра не запущена: нажатия в игре не должны «кликать» в лаунчере за ней.
import { watchGameActivity } from '../../utils/poll';
import { useEffect, useRef, useState } from 'react';

export type BpAction =
  | 'up' | 'down' | 'left' | 'right'
  | 'accept' | 'back' | 'secondary' | 'search'
  | 'prevTab' | 'nextTab' | 'menu'
  | 'pageUp' | 'pageDown';

export type BpInputSource = 'gamepad' | 'keyboard';

const DIRS: BpAction[] = ['up', 'down', 'left', 'right'];
const REPEAT_DELAY = 380;
const REPEAT_EVERY = 110;
const STICK = 0.55;

/** Кнопки стандартной раскладки → действие */
const BUTTONS: [number, BpAction][] = [
  [0, 'accept'], [1, 'back'], [2, 'secondary'], [3, 'search'],
  [4, 'prevTab'], [5, 'nextTab'], [6, 'pageUp'], [7, 'pageDown'], [9, 'menu'], [8, 'menu'],
  [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'],
];

/** Правый стик по вертикали (−1…1) — плавная прокрутка */
function readScrollAxis(): number {
  let v = 0;
  try {
    for (const p of Array.from(navigator.getGamepads?.() || [])) {
      if (!p?.connected) continue;
      const y = p.axes[3] ?? 0;
      if (Math.abs(y) > Math.abs(v)) v = y;
    }
  } catch { /* нет доступа к геймпадам */ }
  return Math.abs(v) < 0.2 ? 0 : v;
}

function readPads(): Set<BpAction> {
  const held = new Set<BpAction>();
  let pads: (Gamepad | null)[] = [];
  try { pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch { return held; }
  for (const p of pads) {
    if (!p || !p.connected) continue;
    for (const [i, a] of BUTTONS) if (p.buttons[i]?.pressed) held.add(a);
    const [x = 0, y = 0] = p.axes;
    if (x < -STICK) held.add('left');
    if (x > STICK) held.add('right');
    if (y < -STICK) held.add('up');
    if (y > STICK) held.add('down');
  }
  return held;
}

let gameRunning = false;
const gameListeners = new Set<() => void>();
watchGameActivity(active => {
  gameRunning = active;
  for (const fn of gameListeners) fn();
});

/** Идёт ли игра (по событиям основного процесса) */
export function useGameRunning(): boolean {
  const [v, setV] = useState(gameRunning);
  useEffect(() => {
    const fn = () => setV(gameRunning);
    gameListeners.add(fn);
    fn();
    return () => { gameListeners.delete(fn); };
  }, []);
  return v;
}

/**
 * Опрос геймпада. onAction получает действие при нажатии (стрелки — с автоповтором при удержании).
 * Возвращает, подключён ли геймпад (для подсказок кнопок).
 */
export function useGamepad(onAction: (a: BpAction) => void, enabled: boolean, onScroll?: (dy: number) => void): boolean {
  const cb = useRef(onAction);
  cb.current = onAction;
  const scrollCb = useRef(onScroll);
  scrollCb.current = onScroll;
  const [connected, setConnected] = useState(hasPad);

  useEffect(() => {
    const on = () => setConnected(hasPad());
    window.addEventListener('gamepadconnected', on);
    window.addEventListener('gamepaddisconnected', on);
    return () => {
      window.removeEventListener('gamepadconnected', on);
      window.removeEventListener('gamepaddisconnected', on);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    let running = false;
    // удержанные с прошлого кадра и время следующего автоповтора стрелки
    let prev = new Set<BpAction>();
    const nextRepeat = new Map<BpAction, number>();
    let first = true;
    let lastT = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      // правый стик: скорость прокрутки — до ~1800 px/с, нелинейно (лёгкий наклон — медленно)
      const dt = lastT ? Math.min(50, now - lastT) : 16;
      lastT = now;
      const ay = readScrollAxis();
      if (ay && scrollCb.current) scrollCb.current(Math.sign(ay) * ay * ay * 1.8 * dt);
      const held = readPads();
      if (held.size) setConnected(true);
      // первый кадр после возврата в окно: уже зажатые кнопки не считаем нажатием
      if (first) { first = false; prev = held; return; }
      for (const a of held) {
        if (!prev.has(a)) {
          cb.current(a);
          if (DIRS.includes(a)) nextRepeat.set(a, now + REPEAT_DELAY);
        } else if (DIRS.includes(a) && now >= (nextRepeat.get(a) ?? Infinity)) {
          cb.current(a);
          nextRepeat.set(a, now + REPEAT_EVERY);
        }
      }
      prev = held;
    };

    const active = () => document.visibilityState === 'visible' && document.hasFocus() && !gameRunning;
    const sync = () => {
      if (active() && !running) {
        running = true;
        first = true;
        lastT = 0;
        raf = requestAnimationFrame(frame);
      } else if (!active() && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    };
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    document.addEventListener('visibilitychange', sync);
    gameListeners.add(sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
      document.removeEventListener('visibilitychange', sync);
      gameListeners.delete(sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return connected;
}

function hasPad(): boolean {
  try {
    return Array.from(navigator.getGamepads?.() || []).some((p) => !!p?.connected);
  } catch { return false; }
}

/** Клавиатура → действие (без модификаторов). Буквы и цифры не трогаем — их ловит экранная клавиатура. */
export function keyToAction(e: KeyboardEvent): BpAction | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  switch (e.key) {
    case 'ArrowUp': return 'up';
    case 'ArrowDown': return 'down';
    case 'ArrowLeft': return 'left';
    case 'ArrowRight': return 'right';
    case 'Enter': case ' ': return 'accept';
    case 'Escape': case 'Backspace': return 'back';
    case 'PageUp': return 'pageUp';
    case 'PageDown': return 'pageDown';
    case 'q': case 'Q': case 'й': case 'Й': return 'prevTab';
    case 'e': case 'E': case 'у': case 'У': return 'nextTab';
    case 'F2': return 'secondary';
    case 'F3': return 'search';
    case 'F10': case 'ContextMenu': return 'menu';
    case 'Tab': return e.shiftKey ? 'prevTab' : 'nextTab';
    default: return null;
  }
}
