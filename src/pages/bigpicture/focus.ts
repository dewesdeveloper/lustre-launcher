// Пространственная навигация: стрелка/крестовина переводит фокус на ближайший элемент в эту
// сторону — по положению на экране, без ручной разметки соседей.

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type Dir = 'up' | 'down' | 'left' | 'right';

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && st.display !== 'none';
}

export function focusables(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter((el) => !el.closest('[data-bp-skip]') && visible(el));
}

/**
 * Где сейчас ходит фокус: окно лаунчера поверх режима (подтверждение, ошибка запуска, выбор
 * кряка) — оно; иначе верхний слой самого режима (экранная клавиатура, меню) или весь режим.
 */
export function navScope(root: HTMLElement): { el: HTMLElement; external: boolean } {
  const rootZ = Number(getComputedStyle(root).zIndex) || 0;
  const overlays = Array.from(document.querySelectorAll<HTMLElement>('.fixed.inset-0'))
    .filter((el) => !root.contains(el) && (Number(getComputedStyle(el).zIndex) || 0) > rootZ && visible(el) && focusables(el).length > 0);
  if (overlays.length) {
    overlays.sort((a, b) => (Number(getComputedStyle(b).zIndex) || 0) - (Number(getComputedStyle(a).zIndex) || 0));
    return { el: overlays[0], external: true };
  }
  const layers = root.querySelectorAll<HTMLElement>('[data-bp-scope]');
  return { el: layers.length ? layers[layers.length - 1] : root, external: false };
}

export function focusEl(el: HTMLElement | null | undefined): boolean {
  if (!el) return false;
  el.focus({ preventScroll: true });
  // заголовок раздела — к верху экрана (видно, что под ним), остальное — ближайшим краем
  el.scrollIntoView({ block: el.hasAttribute('data-bp-section') ? 'start' : 'nearest', inline: 'nearest', behavior: 'smooth' });
  return document.activeElement === el;
}

/** Первый элемент слоя: отмеченный data-bp-autofocus или первый по порядку */
export function focusFirst(scope: HTMLElement): boolean {
  const auto = scope.querySelector<HTMLElement>('[data-bp-autofocus]');
  if (auto && visible(auto) && focusEl(auto)) return true;
  return focusEl(focusables(scope)[0]);
}

/** Сдвиг фокуса в сторону dir. false — дальше в эту сторону ничего нет. */
export function moveFocus(scope: HTMLElement, dir: Dir): boolean {
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !scope.contains(cur) || cur === scope) return focusFirst(scope);
  return focusEl(findNext(scope, dir));
}

/** Ближайший элемент в сторону dir от элемента в фокусе (без перевода фокуса) */
export function findNext(scope: HTMLElement, dir: Dir): HTMLElement | null {
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !scope.contains(cur) || cur === scope) return null;
  const a = cur.getBoundingClientRect();
  const acx = a.left + a.width / 2;
  const acy = a.top + a.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of focusables(scope)) {
    if (el === cur || el.contains(cur) || cur.contains(el)) continue;
    const b = el.getBoundingClientRect();
    const bcx = b.left + b.width / 2;
    const bcy = b.top + b.height / 2;
    let gap: number; // расстояние по направлению движения
    let side: number; // смещение поперёк (0, если проекции перекрываются)
    if (dir === 'right' || dir === 'left') {
      if (dir === 'right' ? bcx <= acx + 1 || b.right <= a.right : bcx >= acx - 1 || b.left >= a.left) continue;
      gap = dir === 'right' ? Math.max(0, b.left - a.right) : Math.max(0, a.left - b.right);
      side = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
      if (side > 0) side += Math.abs(bcy - acy) * 0.5;
    } else {
      if (dir === 'down' ? bcy <= acy + 1 || b.bottom <= a.bottom : bcy >= acy - 1 || b.top >= a.top) continue;
      gap = dir === 'down' ? Math.max(0, b.top - a.bottom) : Math.max(0, a.top - b.bottom);
      side = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
      // при перекрытии — ближе тот, чей центр ближе (сетка: вверх/вниз по тому же столбцу)
      side = side > 0 ? side + Math.abs(bcx - acx) * 0.5 : Math.abs(bcx - acx) * 0.05;
    }
    const score = gap + side * 3;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}
