// Периодический опрос сервера, который не работает впустую.
//
// Раньше каждый виджет держал свой setInterval и спрашивал сервер раз в 20–60 секунд всегда:
// и когда лаунчер свёрнут в трей, и пока идёт игра. Вместе это десятки запросов в минуту с
// каждого ПК — лишняя нагрузка и на игрока (сеть, процессор во время игры), и на сервер.
//
// startPolling пропускает проверки, пока окно скрыто (свёрнуто, в трее) или идёт игра, а когда
// окно снова видно или игра закрылась — сразу делает пропущенную проверку, чтобы данные не
// оказались устаревшими.

type Task = {
  fn: () => unknown;
  ms: number;
  due: number;
  options: PollOptions;
  busy: boolean;
};

const tasks = new Set<Task>();
let timer: ReturnType<typeof setTimeout> | undefined;
let gameRunning = false;
let revision = 0;
const gameListeners = new Set<(active: boolean) => void>();

export function watchGameActivity(listener: (active: boolean) => void) {
  gameListeners.add(listener);
  listener(gameRunning);
  return () => { gameListeners.delete(listener); };
}

function setGameActive(active: boolean) {
  if (gameRunning === active) return;
  gameRunning = active;
  schedule();
  for (const listener of gameListeners) listener(active);
}
const electron = typeof window !== 'undefined' ? (window as any).electron : undefined;

async function syncGames() {
  const current = ++revision;
  try {
    const list = await electron.runningGames();
    if (current === revision) {
      setGameActive(list.length > 0);
    }
  } catch { /* IPC недоступен при закрытии окна */ }
}

electron?.onGameActivity?.((active: boolean) => {
  ++revision;
  setGameActive(active);
});
if (electron?.runningGames) void syncGames();
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', schedule);

if (typeof window !== 'undefined') {
  window.addEventListener?.('focus', schedule);
  window.addEventListener?.('blur', schedule);
}

function paused({ options }: Task) {
  if (gameRunning && options.focusDuringGame && !document.hasFocus()) return true;
  return (!options.whenHidden && document.hidden) || (!options.duringGame && !options.focusDuringGame && gameRunning);
}

// Один таймер на окно. При паузе сохраняем срок, чтобы наверстать только один опрос.
function schedule() {
  clearTimeout(timer);
  let next = Infinity;
  for (const task of tasks) {
    if (!task.busy && !paused(task)) next = Math.min(next, task.due);
  }
  if (Number.isFinite(next)) timer = setTimeout(runDue, Math.max(0, next - Date.now()));
}

function runDue() {
  const now = Date.now();
  for (const task of tasks) {
    if (task.busy || task.due > now || paused(task)) continue;
    task.due = now + task.ms;
    task.busy = true;
    void run(task);
  }
  schedule();
}

async function run(task: Task) {
  try { await task.fn(); } catch { /* ошибку показывает сам виджет */ }
  finally {
    task.busy = false;
    if (tasks.has(task)) schedule();
  }
}

export interface PollOptions {
  /** Опрашивать и во время игры (по умолчанию — нет) */
  duringGame?: boolean;
  /** Опрашивать и в скрытом окне (по умолчанию — нет) */
  whenHidden?: boolean;
  /** Счётчики интерфейса нужны во время игры только при работе с окном. */
  focusDuringGame?: boolean;
  initialDelay?: number;
}

/** Запускает fn каждые ms миллисекунд с паузой на скрытое окно и игру. Возвращает остановку. */
export function startPolling(fn: () => unknown, ms: number, opts: PollOptions = {}): () => void {
  const task = { fn, ms, options: opts, due: Date.now() + (opts.initialDelay ?? ms), busy: false };
  tasks.add(task);
  schedule();
  return () => {
    tasks.delete(task);
    schedule();
  };
}
