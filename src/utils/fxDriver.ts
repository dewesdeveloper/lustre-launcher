// Ограничение частоты кадров декоративных анимаций (уровни эффектов «Минимум» и «Стандарт»).
//
// Пока на странице идёт хоть одна CSS-анимация, Chromium собирает кадр всего окна на каждом
// обновлении монитора — на 120/144 Гц это вдвое-втрое больше работы, чем на 60 Гц. На ноутбуке
// с экраном 144 Гц и встроенной видеокартой «Стандарт» с частотой монитора занимал ~75%
// видеокарты и ~1 ядро процессора — лагала вся система.
// Долгие анимации интерфейса ставим на паузу и сами продвигаем их 30 раз в секунду: медленному
// декору (снег, частицы, пятна фона) этого хватает, а лишних кадров нет. Короткие анимации
// (окна, переходы, наведение) и спиннеры не трогаем. На «Максимуме» — частота монитора.

const TICK_MS = 1000 / 30;
/** Конечные анимации длиннее этого — тоже декор (баннер магазина: Ken Burns 16 с, полоса слайда 7 с) */
const LONG_MS = 3000;
const SMOOTH_NAMES = new Set(['spin', 'ping']);

let timer: number | null = null;
let last = 0;
/** Анимации, которые поставили на паузу мы, а не CSS: при выключении их надо отпустить */
const held = new Set<Animation>();

const isDecor = (a: Animation): boolean => {
  if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) return false;
  if (typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation && SMOOTH_NAMES.has(a.animationName)) return false;
  const timing = a.effect?.getComputedTiming();
  if (!timing) return false;
  return timing.iterations === Infinity || Number(timing.endTime) >= LONG_MS;
};

/** CSS сам держит анимацию на паузе (окно в фоне, наведение на баннер) */
const cssPaused = (a: Animation): boolean => {
  if (typeof CSSAnimation === 'undefined' || !(a instanceof CSSAnimation)) return false;
  const effect = a.effect as KeyframeEffect | null;
  const target = effect?.target;
  if (!target) return false;
  const state = getComputedStyle(target, effect.pseudoElement).animationPlayState;
  return state.split(',').every((s) => s.trim() === 'paused');
};

/** Окно лаунчера в фоне — анимации стоят целиком (MotionFX.tsx, utils/windowIdle.ts) */
const windowAsleep = () => {
  const root = document.documentElement;
  return root.classList.contains('fx-paused') || root.hasAttribute('data-app-idle') || root.hasAttribute('data-decor-quiet');
};

function tick() {
  const now = performance.now();
  const dt = now - last;
  last = now;
  if (windowAsleep() || document.documentElement.hasAttribute('data-game-active')) return;
  for (const a of document.getAnimations()) {
    if (!isDecor(a)) continue;
    if (a.playState === 'running') { a.pause(); held.add(a); }
    if (a.playState !== 'paused' || cssPaused(a)) continue;
    const end = Number(a.effect?.getComputedTiming().endTime);
    const next = (Number(a.currentTime) || 0) + dt;
    // конец конечной анимации — через finish(), чтобы пришёл animationend (по нему листается баннер)
    if (Number.isFinite(end) && next >= end) { a.finish(); held.delete(a); }
    else a.currentTime = next;
  }
  for (const a of held) if (a.playState === 'idle' || a.playState === 'finished') held.delete(a);
}

/** Включить (уровень «Минимум») или выключить ограничение 60 кадров в секунду */
export function setFrameCap(on: boolean) {
  if (on) {
    if (timer !== null) return;
    last = performance.now();
    tick();
    timer = window.setInterval(tick, TICK_MS);
    return;
  }
  if (timer !== null) { window.clearInterval(timer); timer = null; }
  for (const a of held) if (a.playState === 'paused') a.play();
  held.clear();
}
