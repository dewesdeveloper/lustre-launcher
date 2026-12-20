import { useEffect, useMemo, useState } from 'react';
import { Heart, Search } from 'lucide-react';
import api from '../../api';
import type { InstalledGame, LibraryEntry } from '../library/types';
import { findInstalled } from '../../utils/installedMatch';
import { formatPlaytime } from '../../utils/playtime';
import { LIBRARY_CHANGED_EVENT } from '../../utils/libraryEvents';
import { useBp, useBpHandler } from './context';
import { Empty, GameTile, Glyph, Spinner } from './ui';

type Filter = 'all' | 'installed' | 'favorites';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Все игры' },
  { id: 'installed', label: 'Установленные' },
  { id: 'favorites', label: 'Избранное' },
];

const time = (iso?: string) => (iso ? new Date(iso).getTime() || 0 : 0);

export default function LibraryScreen({ active }: { active: boolean }) {
  const bp = useBp();
  const electron = (window as any).electron;
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [installed, setInstalled] = useState<InstalledGame[]>([]);
  const [filter, setFilter] = useState<Filter>(() => (electron ? 'installed' : 'all'));
  const [query, setQuery] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const all: LibraryEntry[] = [];
        for (let offset = 0; ; offset += 100) {
          const res = await api.get('/library/', { params: { limit: 100, offset } });
          const chunk: LibraryEntry[] = Array.isArray(res.data) ? res.data : [];
          all.push(...chunk);
          if (chunk.length < 100) break;
        }
        if (alive) { setEntries(all); setError(false); }
      } catch {
        if (alive) { setError(true); setEntries((e) => e || []); }
      }
      electron?.installedGames?.().then((l: InstalledGame[]) => alive && setInstalled(l || [])).catch(() => {});
    };
    void load();
    window.addEventListener(LIBRARY_CHANGED_EVENT, load);
    return () => { alive = false; window.removeEventListener(LIBRARY_CHANGED_EVENT, load); };
  }, [electron]);

  // недавние сверху: сначала по последнему запуску, потом по дате добавления
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (entries || [])
      .map((e) => ({ e, local: findInstalled(e.game?.ID ?? e.game_id, e.game?.title, installed) }))
      .filter(({ e, local }) => {
        if (filter === 'installed' && !local) return false;
        if (filter === 'favorites' && !e.favorite) return false;
        return !q || (e.game?.title || '').toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const la = Math.max(time(a.e.last_played_at), a.local?.lastPlayedAt || 0);
        const lb = Math.max(time(b.e.last_played_at), b.local?.lastPlayedAt || 0);
        return lb - la || time(b.e.created_at) - time(a.e.created_at);
      });
  }, [entries, installed, filter, query]);

  const search = () => bp.openKeyboard({ title: 'Поиск в библиотеке', value: query, onChange: setQuery });
  useBpHandler((a) => {
    if (a === 'search') { search(); return true; }
    return false;
  }, active);

  return (
    <div className="bp-screen">
      <div className="bp-toolbar">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className={`bp-chip ${filter === f.id ? 'on' : ''}`} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
        <button type="button" className={`bp-chip bp-search-chip ${query ? 'on' : ''}`} onClick={search}>
          <Search size={18} /> {query ? `«${query}»` : 'Поиск'} <Glyph k="search" pad={bp.pad} />
        </button>
        {query ? <button type="button" className="bp-chip" onClick={() => setQuery('')}>Сбросить</button> : null}
        <span className="bp-count">{entries ? `${list.length} из ${entries.length}` : ''}</span>
      </div>

      {entries === null ? <Spinner label="Загружаем библиотеку…" /> : list.length === 0 ? (
        <Empty>
          {error ? 'Не удалось загрузить библиотеку — проверьте подключение'
            : entries.length === 0 ? 'В библиотеке пока нет игр — найдите их в разделе «Каталог»'
            : filter === 'installed' && !query ? 'Нет установленных игр — переключитесь на «Все игры»'
            : 'Ничего не найдено'}
        </Empty>
      ) : (
        <div className="bp-grid">
          {list.map(({ e, local }, i) => (
            <GameTile
              key={e.id}
              focusKey={`lib-${e.game_id}`}
              autoFocus={i === 0}
              game={e.game || { title: '' }}
              badge={e.favorite ? <Heart size={16} className="fill-current" /> : null}
              sub={local
                ? <span className="ok">Установлена{(e.playtime_ms || 0) > 0 ? ` · ${formatPlaytime(e.playtime_ms)}` : ''}</span>
                : <span>Не установлена</span>}
              onClick={() => bp.openGame(e.game_id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
