// Вид и фильтры списка игр в библиотеке: хранятся на этом компьютере (localStorage),
// чтобы при следующем открытии библиотека выглядела так же
import type { LibraryEntry } from './types';

export type LibraryView = 'grid' | 'list';
export type LibrarySort = 'added' | 'title' | 'playtime' | 'last_played';
export type LibraryPlayed = 'any' | 'played' | 'unplayed';

export interface LibraryViewPrefs {
  view: LibraryView;
  sort: LibrarySort;
  /** id тега; 0 — любой */
  tag: number;
  played: LibraryPlayed;
}

export const DEFAULT_VIEW_PREFS: LibraryViewPrefs = { view: 'grid', sort: 'added', tag: 0, played: 'any' };

const KEY = 'library_view_prefs';

export const SORT_OPTIONS: [LibrarySort, string][] = [
  ['added', 'Недавно добавленные'],
  ['last_played', 'Недавно запущенные'],
  ['playtime', 'Больше наиграно'],
  ['title', 'По названию'],
];

export const PLAYED_OPTIONS: [LibraryPlayed, string][] = [
  ['any', 'Все игры'],
  ['played', 'Запускались'],
  ['unplayed', 'Ещё не запускались'],
];

export function loadViewPrefs(): LibraryViewPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      view: v.view === 'list' ? 'list' : 'grid',
      sort: SORT_OPTIONS.some(([k]) => k === v.sort) ? v.sort : 'added',
      tag: Number.isInteger(v.tag) && v.tag > 0 ? v.tag : 0,
      played: PLAYED_OPTIONS.some(([k]) => k === v.played) ? v.played : 'any',
    };
  } catch {
    return DEFAULT_VIEW_PREFS;
  }
}

export function saveViewPrefs(prefs: LibraryViewPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* хранилище недоступно */ }
}

const wasPlayed = (e: LibraryEntry) => (e.playtime_ms || 0) > 0 || !!e.last_played_at;
const time = (s?: string) => (s ? Date.parse(s) || 0 : 0);

/** Теги игр библиотеки — для фильтра: самые частые сверху */
export function libraryTags(entries: LibraryEntry[]): { id: number; name: string; count: number }[] {
  const map = new Map<number, { id: number; name: string; count: number }>();
  for (const e of entries) {
    for (const t of e.game?.tags || []) {
      const cur = map.get(t.id);
      if (cur) cur.count++;
      else map.set(t.id, { id: t.id, name: t.name, count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'));
}

/** Фильтр по тегу и запускам, затем сортировка. Порядок «Недавно добавленные» — как отдаёт сервер */
export function applyViewPrefs(entries: LibraryEntry[], prefs: LibraryViewPrefs): LibraryEntry[] {
  let list = entries;
  if (prefs.tag) list = list.filter((e) => e.game?.tags?.some((t) => t.id === prefs.tag));
  if (prefs.played === 'played') list = list.filter(wasPlayed);
  else if (prefs.played === 'unplayed') list = list.filter((e) => !wasPlayed(e));
  switch (prefs.sort) {
    case 'title':
      return [...list].sort((a, b) => (a.game?.title || '').localeCompare(b.game?.title || '', 'ru', { sensitivity: 'base' }));
    case 'playtime':
      return [...list].sort((a, b) => (b.playtime_ms || 0) - (a.playtime_ms || 0));
    case 'last_played':
      return [...list].sort((a, b) => time(b.last_played_at) - time(a.last_played_at));
    default:
      return list;
  }
}
