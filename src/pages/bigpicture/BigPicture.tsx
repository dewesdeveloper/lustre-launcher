// Big Picture — полноэкранный интерфейс лаунчера для геймпада и телевизора. Слой поверх
// главного окна: всё фоновое (учёт времени в игре, чат, звонки, загрузки) продолжает работать,
// после выхода окно возвращается как было.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Download, Gamepad2, LayoutGrid, LogOut, Store, Users, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BpCtx, type BpApi, type BpHandler, type KeyboardRequest } from './context';
import { keyToAction, useGamepad, type BpAction } from './input';
import { findNext, focusEl, focusFirst, moveFocus, navScope, type Dir } from './focus';
import { consumeBpNavigation } from './store';
import { closeBigPicture } from './store';
import { Glyph } from './ui';
import { bpSound } from './sounds';
import { motionReduced } from '../../utils/uiFx';
import LibraryScreen from './LibraryScreen';
import CatalogScreen from './CatalogScreen';
import DownloadsScreen from './DownloadsScreen';
import FriendsScreen from './FriendsScreen';
import GameScreen from './GameScreen';
import OnScreenKeyboard from './OnScreenKeyboard';
import './bigpicture.css';

type Tab = 'library' | 'catalog' | 'downloads' | 'friends';
const TABS: { id: Tab; label: string; Icon: typeof LayoutGrid }[] = [
  { id: 'library', label: 'Библиотека', Icon: LayoutGrid },
  { id: 'catalog', label: 'Каталог', Icon: Store },
  { id: 'downloads', label: 'Загрузки', Icon: Download },
  { id: 'friends', label: 'Друзья', Icon: Users },
];
const DIRS = new Set<BpAction>(['up', 'down', 'left', 'right']);

type Entry = { gameId: number; returnTo: HTMLElement | null };

/** Что прокручивать: список в открытом слое или страницу режима */
function scrollBox(root: HTMLElement, scope: HTMLElement): HTMLElement | null {
  if (scope !== root) {
    const inner = scope.querySelector<HTMLElement>('.bp-sheet, .bp-scroll');
    if (inner && inner.scrollHeight > inner.clientHeight) return inner;
    return null;
  }
  return root.querySelector<HTMLElement>('.bp-body');
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return <span className="bp-clock">{now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>;
}

export default function BigPicture() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('library');
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set(['library']));
  const [stack, setStack] = useState<Entry[]>([]);
  const [osk, setOsk] = useState<(KeyboardRequest & { returnTo: HTMLElement | null }) | null>(null);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [padMode, setPadMode] = useState(true);
  // заставка при входе (без неё — при «уменьшить движение» в системе или упрощённом режиме)
  const [intro, setIntro] = useState(() => !motionReduced());
  const handlers = useRef<BpHandler[]>([]);
  // куда вернуть фокус, когда закроется слой (меню)
  const menuReturn = useRef<HTMLElement | null>(null);

  const top = stack[stack.length - 1];

  // фокус после смены экрана: на отмеченный элемент или первый в содержимом. Экран может ещё
  // грузиться (кнопок нет) — пробуем снова, пока игрок сам не нажал что-нибудь
  const focusToken = useRef(0);
  const focusSoon = useCallback((el?: HTMLElement | null) => {
    const token = ++focusToken.current;
    let tries = 0;
    const attempt = () => {
      const root = rootRef.current;
      if (!root || token !== focusToken.current) return;
      if (el && el.isConnected && focusEl(el)) return;
      const { el: scope } = navScope(root);
      const content = scope === root ? root.querySelector<HTMLElement>('[data-bp-active]') : scope;
      if (content && focusFirst(content)) return;
      if (++tries < 40) { window.setTimeout(attempt, 100); return; }
      focusFirst(scope);
    };
    requestAnimationFrame(() => requestAnimationFrame(attempt));
  }, []);

  const switchTab = useCallback((t: Tab) => {
    setTab(t);
    setStack([]);
    setVisited((v) => (v.has(t) ? v : new Set(v).add(t)));
    bpSound('tab');
    focusSoon();
  }, [focusSoon]);

  const exit = useCallback((path?: string) => {
    closeBigPicture();
    if (path) navigate(path);
  }, [navigate]);

  const toastTimer = useRef(0);
  const api = useMemo<Omit<BpApi, 'pad'>>(() => ({
    openGame: (gameId) => {
      setStack((s) => [...s, { gameId, returnTo: document.activeElement as HTMLElement | null }]);
      focusSoon();
    },
    openKeyboard: (req) => {
      setOsk({ ...req, returnTo: document.activeElement as HTMLElement | null });
      focusSoon();
    },
    toast: (text) => {
      setToast(text);
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 4500);
    },
    exit,
    addHandler: (fn) => {
      handlers.current.push(fn);
      return () => { handlers.current = handlers.current.filter((h) => h !== fn); };
    },
  }), [exit, focusSoon]);

  const back = useCallback(() => {
    if (menu) { setMenu(false); bpSound('back'); focusSoon(menuReturn.current); return; }
    if (stack.length) {
      bpSound('back');
      const ret = stack[stack.length - 1].returnTo;
      setStack((s) => s.slice(0, -1));
      focusSoon(ret);
    }
  }, [menu, stack, focusSoon]);

  const closeOsk = useCallback(() => {
    setOsk((o) => { if (o) { bpSound('back'); focusSoon(o.returnTo); } return null; });
  }, [focusSoon]);

  const handle = useCallback((a: BpAction, source: 'gamepad' | 'keyboard') => {
    const root = rootRef.current;
    if (!root) return;
    focusToken.current++; // игрок управляет сам — отложенная фокусировка больше не нужна
    const { el: scope, external } = navScope(root);
    const active = document.activeElement as HTMLElement | null;

    // поверх режима открыто окно лаунчера (подтверждение, ошибка запуска): ходим по его кнопкам
    if (external) {
      if (DIRS.has(a)) bpSound(moveFocus(scope, a as Dir) ? 'move' : 'bump');
      else if (a === 'accept' && source === 'gamepad') {
        if (active && scope.contains(active) && active !== scope) active.click();
        else focusFirst(scope);
      } else if (a === 'back' && source === 'gamepad') {
        bpSound('back');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
      return;
    }

    for (let i = handlers.current.length - 1; i >= 0; i--) if (handlers.current[i](a)) return;

    if (DIRS.has(a)) {
      // вверх/вниз по странице: если до следующей кнопки больше трети экрана текста — сначала
      // прокручиваем, чтобы длинное описание или список не пролетали мимо
      if ((a === 'down' || a === 'up') && !scope.closest('.bp-osk-layer')) {
        const box = scrollBox(root, scope);
        if (box) {
          const next = findNext(scope, a as Dir);
          const br = box.getBoundingClientRect();
          const far = !next || (a === 'down'
            ? next.getBoundingClientRect().top > br.bottom + br.height * 0.3
            : next.getBoundingClientRect().bottom < br.top - br.height * 0.3);
          const canScroll = a === 'down' ? box.scrollTop + box.clientHeight < box.scrollHeight - 2 : box.scrollTop > 2;
          if (far && canScroll) {
            box.scrollBy({ top: (a === 'down' ? 1 : -1) * box.clientHeight * 0.6, behavior: 'smooth' });
            bpSound('move');
            return;
          }
        }
      }
      bpSound(moveFocus(scope, a as Dir) ? (scope.closest('.bp-osk-layer') ? 'key' : 'move') : 'bump');
      return;
    }
    if (a === 'pageUp' || a === 'pageDown') {
      const box = scrollBox(root, scope);
      box?.scrollBy({ top: (a === 'pageDown' ? 1 : -1) * box.clientHeight * 0.85, behavior: 'smooth' });
      return;
    }
    switch (a) {
      case 'accept':
        if (active && scope.contains(active) && active !== scope) active.click();
        else focusFirst(scope);
        return;
      case 'back': back(); return;
      case 'menu':
        if (menu) back();
        else { menuReturn.current = active; setMenu(true); bpSound('open'); focusSoon(); }
        return;
      case 'prevTab':
      case 'nextTab': {
        if (menu) return;
        const i = TABS.findIndex((t) => t.id === tab);
        const next = TABS[(i + (a === 'nextTab' ? 1 : TABS.length - 1)) % TABS.length].id;
        switchTab(next);
        return;
      }
      default:
    }
  }, [back, menu, tab, switchTab, focusSoon]);

  // правый стик — плавная прокрутка того, что сейчас на экране (страница или открытый список)
  const onStickScroll = useCallback((dy: number) => {
    const root = rootRef.current;
    if (!root) return;
    const { el: scope, external } = navScope(root);
    if (external) return;
    const box = scrollBox(root, scope);
    if (box) box.scrollTop += dy;
  }, []);
  const pad = useGamepad((a) => { setPadMode(true); handle(a, 'gamepad'); }, true, onStickScroll);

  // встроенные блоки обычного интерфейса (сообщество, отзывы) открывают свои страницы —
  // показываем их в обычном режиме, а не за слоем Big Picture
  const location = useLocation();
  const firstPath = useRef(location.pathname + location.search);
  useEffect(() => {
    const path = location.pathname + location.search;
    if (path === firstPath.current) return;
    firstPath.current = path;
    if (consumeBpNavigation()) return; // переход сделал сам режим (загрузка игры)
    closeBigPicture();
  }, [location.pathname, location.search]);

  // клавиатура
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = keyToAction(e);
      if (!a) return;
      const root = rootRef.current;
      if (!root) return;
      const { external } = navScope(root);
      // в окне лаунчера Enter и Esc работают как обычно
      if (external && !DIRS.has(a)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat && !DIRS.has(a)) return;
      setPadMode(true);
      handle(a, 'keyboard');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handle]);

  // мышь: наведение выделяет элемент, как стрелки (только при настоящем движении — не при прокрутке)
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let moved = 0;
    const onMove = (e: MouseEvent) => {
      if (!e.movementX && !e.movementY) return;
      moved = performance.now();
      setPadMode(false);
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || performance.now() - moved > 150) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('button:not([disabled]), a[href]');
      if (el && el !== document.activeElement && root.contains(el) && !el.closest('[data-bp-skip]')) {
        el.focus({ preventScroll: true });
        bpSound(el.closest('.bp-osk') ? 'key' : 'move');
      }
    };
    // нажатие кнопки (мышью или A/Enter — они тоже «кликают»): вкладки звучат сами в switchTab
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!el || el.disabled || el.closest('.bp-tab')) return;
      bpSound(el.closest('.bp-osk-keys') ? 'key' : 'select');
    };
    root.addEventListener('click', onClick, true);
    root.addEventListener('mousemove', onMove);
    root.addEventListener('pointerover', onOver);
    return () => {
      root.removeEventListener('mousemove', onMove);
      root.removeEventListener('pointerover', onOver);
      root.removeEventListener('click', onClick, true);
    };
  }, []);

  // вход в режим: фокус внутрь
  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    focusSoon();
    bpSound('intro');
    if (!intro) return;
    const t = window.setTimeout(() => setIntro(false), 1600);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSoon]);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const ctx = useMemo<BpApi>(() => ({ ...api, pad }), [api, pad]);
  const profile = (user as any)?.profile;
  const name = profile?.display_name || user?.username || '';

  return (
    <BpCtx.Provider value={ctx}>
      <div ref={rootRef} className={`bp-root fixed inset-0 ${padMode ? 'bp-pad-mode' : ''} ${intro ? 'bp-entering' : ''}`} tabIndex={-1} role="application" aria-label="Lustre Big Picture">
        <header className="bp-top">
          <div className="bp-logo"><Gamepad2 size={26} /> LUSTRE <span>BIG PICTURE</span></div>
          <nav className="bp-tabs">
            <span className="bp-tabs-hint"><Glyph k="tabs" pad={pad} /></span>
            {TABS.map(({ id, label, Icon }) => (
              <button key={id} type="button" className={`bp-tab ${tab === id && !top ? 'on' : ''} ${tab === id ? 'cur' : ''}`} onClick={() => switchTab(id)}>
                <Icon size={20} /> {label}
              </button>
            ))}
          </nav>
          <div className="bp-top-right">
            <Clock />
            {user ? (
              <span className="bp-user">
                {profile?.avatar_url ? <img src={profile.avatar_url} alt="" draggable={false} /> : null}
                {name}
              </span>
            ) : null}
            <button type="button" className="bp-exit" onClick={() => exit()} title="Выйти из Big Picture">
              <X size={22} />
            </button>
          </div>
        </header>

        <main className="bp-body custom-scrollbar">
          {TABS.map(({ id }) => {
            if (!visited.has(id)) return null;
            const shown = tab === id && !top;
            const active = shown && !osk && !menu;
            return (
              <section key={id} hidden={!shown} data-bp-active={shown || undefined}>
                {id === 'library' && <LibraryScreen active={active} />}
                {id === 'catalog' && <CatalogScreen active={active} />}
                {id === 'downloads' && <DownloadsScreen />}
                {id === 'friends' && <FriendsScreen />}
              </section>
            );
          })}
          {top ? (
            <section key={`game-${top.gameId}-${stack.length}`} data-bp-active>
              <GameScreen gameId={top.gameId} active={!osk && !menu} />
            </section>
          ) : null}
        </main>

        <footer className="bp-hints">
          <span><Glyph k="accept" pad={pad} /> Выбрать</span>
          {top || menu || osk ? <span><Glyph k="back" pad={pad} /> Назад</span> : null}
          {!top && (tab === 'library' || tab === 'catalog') ? <span><Glyph k="search" pad={pad} /> Поиск</span> : null}
          {top ? <span><Glyph k="secondary" pad={pad} /> Избранное</span> : null}
          <span><Glyph k="menu" pad={pad} /> Меню</span>
          {!pad ? <span className="muted">Подключите геймпад — управление подстроится само</span> : null}
        </footer>

        {menu ? (
          <div className="bp-layer" data-bp-scope onClick={(e) => { if (e.target === e.currentTarget) back(); }}>
            <div className="bp-sheet bp-menu">
              <h2>Меню</h2>
              <div className="bp-sheet-list">
                <button type="button" className="bp-row" data-bp-autofocus onClick={back}>Продолжить</button>
                <button type="button" className="bp-row" onClick={() => exit()}><LogOut size={20} /> Выйти из Big Picture</button>
              </div>
            </div>
          </div>
        ) : null}

        {intro ? (
          <div className="bp-splash" aria-hidden>
            <div className="bp-splash-logo">
              <Gamepad2 size={64} />
              <div>LUSTRE</div>
              <span>BIG PICTURE</span>
            </div>
            <i className="bp-splash-line" />
          </div>
        ) : null}
        {osk ? <OnScreenKeyboard req={osk} onClose={closeOsk} /> : null}
        {toast ? <div className="bp-toast" role="status">{toast}</div> : null}
      </div>
    </BpCtx.Provider>
  );
}
