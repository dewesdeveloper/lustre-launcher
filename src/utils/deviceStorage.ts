// Данные об этом компьютере, которые раньше лежали в localStorage: что скачано и какие
// обновления игр идут, очередь автоустановки, управление загрузками с телефона, заметки из
// оверлея. В лаунчере они хранятся файлом device-state.json в папке данных
// (electron/deviceStore.cjs) и не пропадают вместе с хранилищем страницы. На сайте файлов
// нет — там по-прежнему localStorage. Интерфейс тот же: строки по ключу.
// До 0.2.29 всё это было в localStorage — при первом обращении переносится в файл один раз.

/** Ключи, которые хранятся файлом (должны совпадать с KEYS и PREFIXES в electron/deviceStore.cjs) */
const KEYS = [
  'lustre_torrent_hashes', 'lustre_torrent_update', 'lustre_torrent_update_skip', 'lustre_torrent_update_notified',
  'lustre_itch_versions', 'lustre_itch_update', 'lustre_itch_update_skip',
  'lustre_auto_install',
  'lustre_remote_downloads', 'lustre_auto_install_all',
];
const PREFIXES = ['lh_overlay_notes:'];
const isDeviceKey = (k: string) => KEYS.includes(k) || PREFIXES.some((p) => k.startsWith(p) && k.length > p.length);

type Store = {
  get: (key: string) => string | null;
  set: (key: string, value: string) => boolean;
  remove: (key: string) => boolean;
  migrated: () => boolean;
  importLegacy: (entries: Record<string, string>) => number;
};
const store = (): Store | undefined => (window as any).electron?.deviceStore;

let migrationDone = false;
function migrate(s: Store) {
  if (migrationDone) return;
  migrationDone = true;
  try {
    const old: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && isDeviceKey(k)) old.push(k);
    }
    if (!s.migrated()) {
      const entries: Record<string, string> = {};
      for (const k of old) { const v = localStorage.getItem(k); if (v !== null) entries[k] = v; }
      s.importLegacy(entries);
    }
    // перенесено (сейчас или раньше) — старые копии в localStorage больше не нужны
    for (const k of old) localStorage.removeItem(k);
  } catch (e) {
    console.warn('[device-storage] перенос из localStorage:', e);
  }
}

export const deviceStorage = {
  getItem(key: string): string | null {
    const s = store();
    if (!s) { try { return localStorage.getItem(key); } catch { return null; } }
    migrate(s);
    try { return s.get(key); } catch { return null; }
  },
  setItem(key: string, value: string): void {
    const s = store();
    if (!s) { try { localStorage.setItem(key, value); } catch { /* приватный режим или переполнено */ } return; }
    migrate(s);
    try { s.set(key, value); } catch { /* не записалось — не критично */ }
  },
  removeItem(key: string): void {
    const s = store();
    if (!s) { try { localStorage.removeItem(key); } catch { /* ignore */ } return; }
    migrate(s);
    try { s.remove(key); } catch { /* ignore */ }
  },
};
