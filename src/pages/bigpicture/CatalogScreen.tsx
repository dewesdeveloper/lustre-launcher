import { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Check, Globe, Search, Shield, Tags, X } from 'lucide-react';
import api from '../../api';
import { catalogRelevance, compileQuery, scoreGame } from '../../utils/gameSearch';
import { useSettings } from '../../context/SettingsContext';
import { useAdultConsent } from '../../components/AdultGate/AdultGate';
import { AGE_ORDER, AGE_RATINGS, CONTENT_TAG_MAP, SORT_OPTIONS, gameRank, releaseTime, titleCollator } from '../market/constants';
import { expandCompactCatalog, isCompactCatalog } from '../market/catalogCompact';
import type { SortKey } from '../market/types';
import { useBp, useBpHandler } from './context';
import { Empty, GameTile, Glyph, Spinner } from './ui';
import { bpSound } from './sounds';

type CatalogGame = {
  ID: number; title: string; header_image?: string; banner_url?: string; developer?: string;
  age_rating?: string; is_adult?: boolean; release_date?: string;
  tags?: { name?: string }[]; languages?: { name?: string }[];
  /** [лучшие ×1000, популярность ×10, жемчужины ×1000] из снимка каталога */
  rank?: number[];
};

const PAGE = 60;

// Весь каталог (снимок /games/catalog с ETag) — для поиска и фильтров, один раз за сеанс режима
let snapshot: Promise<CatalogGame[]> | null = null;
function loadSnapshot(): Promise<CatalogGame[]> {
  if (!snapshot) {
    snapshot = api.get('/games/catalog', { params: { v: 2 }, timeout: 180_000 })
      .then((r) => (isCompactCatalog(r.data) ? expandCompactCatalog(r.data) : Array.isArray(r.data) ? r.data : []))
      .catch((e) => { snapshot = null; throw e; });
  }
  return snapshot;
}

type Sheet = 'sort' | 'tags' | 'lang' | 'age' | null;
type Option = { id: string; label: string; count?: number };

/** Шторка выбора: список крупных кнопок, B — закрыть */
function PickSheet({ title, options, selected, multi, onPick, onClear, onClose }: {
  title: string; options: Option[]; selected: string[]; multi?: boolean;
  onPick: (id: string) => void; onClear?: () => void; onClose: () => void;
}) {
  const bp = useBp();
  return (
    <div className="bp-layer" data-bp-scope onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`bp-sheet ${multi ? 'wide' : ''}`}>
        <h2>{title}</h2>
        {onClear && selected.length ? (
          <button type="button" className="bp-row" onClick={onClear}><X size={20} /> Сбросить выбор</button>
        ) : null}
        <div className={multi ? 'bp-sheet-grid' : 'bp-sheet-list'}>
          {options.map((o, i) => {
            const on = selected.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                className={`${multi ? 'bp-pick' : 'bp-row'} ${on ? 'on' : ''}`}
                data-bp-autofocus={(selected.length ? on && o.id === selected[0] : i === 0) || undefined}
                onClick={() => onPick(o.id)}
              >
                {on ? <Check size={18} /> : null}
                <span className="grow">{o.label}</span>
                {o.count != null ? <span className="muted">{o.count}</span> : null}
              </button>
            );
          })}
        </div>
        <div className="bp-sheet-hints">
          <span><Glyph k="accept" pad={bp.pad} /> {multi ? 'Отметить' : 'Выбрать'}</span>
          <span><Glyph k="back" pad={bp.pad} /> {multi ? 'Готово' : 'Закрыть'}</span>
        </div>
      </div>
    </div>
  );
}

export default function CatalogScreen({ active }: { active: boolean }) {
  const bp = useBp();
  const [fresh, setFresh] = useState<CatalogGame[] | null>(null);
  const [all, setAll] = useState<CatalogGame[] | null>(null);
  const [tagList, setTagList] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('relevance');
  const [tags, setTags] = useState<string[]>([]);
  const [lang, setLang] = useState('');
  const [age, setAge] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState(false);

  // те же ограничения, что в обычном каталоге: возраст из настроек магазина, 18+ только после
  // подтверждения возраста, скрытые категории контента
  const { getStoreFilters, getAgeRating, getHideAdult } = useSettings();
  const { confirmed: adultConfirmed } = useAdultConsent();
  const hideAdult = getHideAdult() || !adultConfirmed;
  const allowed = useMemo(() => {
    const maxAge = AGE_ORDER[getAgeRating()] ?? 18;
    const blocked: string[] = [];
    for (const [cat, on] of Object.entries(getStoreFilters())) if (on && CONTENT_TAG_MAP[cat]) blocked.push(...CONTENT_TAG_MAP[cat]);
    return (g: CatalogGame) => {
      if (hideAdult && g.is_adult) return false;
      if ((AGE_ORDER[g.age_rating || ''] ?? 0) > maxAge) return false;
      if (blocked.length) {
        const names = (g.tags || []).map((t) => String(t?.name || '').toLowerCase());
        if (blocked.some((b) => names.some((n) => n.includes(b)))) return false;
      }
      return true;
    };
  }, [getStoreFilters, getAgeRating, hideAdult]);

  const filtering = !!(query.trim() || tags.length || lang || age || sort !== 'relevance');

  // новинки: 18+ отсекает сервер — иначе после большого импорта таких игр все 60 новых скрывались
  // и экран оставался пустым
  useEffect(() => {
    let alive = true;
    setFresh(null);
    api.get('/games/', { params: { limit: PAGE, offset: 0, sort: 'added-new', view: 'catalog', ...(hideAdult ? { adult: 0 } : {}) } })
      .then((r) => alive && setFresh(Array.isArray(r.data) ? r.data : []))
      .catch(() => { if (alive) { setFresh([]); setError(true); } });
    return () => { alive = false; };
  }, [hideAdult]);

  useEffect(() => {
    let alive = true;
    api.get('/tags/')
      .then((r) => alive && setTagList(((r.data || []) as { name: string }[]).map((t) => t.name).filter(Boolean).sort((a, b) => titleCollator.compare(a, b))))
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // все новинки скрыты возрастом или категориями из настроек — берём новые из всего каталога
  const freshHidden = !!fresh?.length && !fresh.some(allowed);

  // весь каталог нужен для поиска и фильтров, а также чтобы посчитать языки
  useEffect(() => {
    if ((!filtering && !freshHidden && sheet !== 'lang') || all) return;
    let alive = true;
    loadSnapshot().then((l) => alive && setAll(l)).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [filtering, freshHidden, sheet, all]);

  useEffect(() => { setLimit(PAGE); }, [query, sort, tags, lang, age]);

  const langs = useMemo(() => {
    const m = new Map<string, number>();
    for (const g of all || []) if (allowed(g)) for (const l of g.languages || []) if (l?.name) m.set(l.name, (m.get(l.name) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, label: id, count }));
  }, [all, allowed]);

  const results = useMemo(() => {
    if (!filtering && !freshHidden) return fresh && fresh.filter(allowed);
    if (!all) return error ? [] : null;
    const q = query.trim() ? compileQuery(query) : null;
    const scores = new Map<CatalogGame, number>();
    const list = all.filter((g) => {
      if (!allowed(g)) return false;
      if (age && g.age_rating !== age) return false;
      if (tags.length) {
        const names = (g.tags || []).map((t) => t?.name);
        if (!tags.every((t) => names.includes(t))) return false;
      }
      if (lang && !(g.languages || []).some((l) => l?.name === lang)) return false;
      if (q) {
        const s = scoreGame(g as any, q);
        if (s <= 0) return false;
        scores.set(g, catalogRelevance(s, gameRank(g, 0)));
      }
      return true;
    });
    const byDate = (a: CatalogGame, b: CatalogGame, dir: 1 | -1) => {
      const ta = releaseTime(a.release_date || '');
      const tb = releaseTime(b.release_date || '');
      if (ta === null && tb === null) return 0;
      if (ta === null) return 1;
      if (tb === null) return -1;
      return (ta - tb) * dir;
    };
    list.sort((a, b) => {
      switch (sort) {
        case 'title-asc': return titleCollator.compare(a.title || '', b.title || '');
        case 'title-desc': return titleCollator.compare(b.title || '', a.title || '');
        case 'date-new': return byDate(a, b, -1);
        case 'date-old': return byDate(a, b, 1);
        case 'added-new': return b.ID - a.ID;
        case 'added-old': return a.ID - b.ID;
        case 'best': return gameRank(b, 0) - gameRank(a, 0) || b.ID - a.ID;
        case 'trending': return gameRank(b, 1) - gameRank(a, 1) || gameRank(b, 0) - gameRank(a, 0) || b.ID - a.ID;
        case 'gems': return gameRank(b, 2) - gameRank(a, 2) || gameRank(b, 0) - gameRank(a, 0) || b.ID - a.ID;
        default: return ((scores.get(b) || 0) - (scores.get(a) || 0)) || gameRank(b, 0) - gameRank(a, 0) || b.ID - a.ID;
      }
    });
    return list;
  }, [filtering, freshHidden, fresh, all, allowed, query, tags, lang, age, sort, error]);

  const search = () => bp.openKeyboard({ title: 'Поиск в каталоге', value: query, onChange: setQuery });
  const closeSheet = () => { setSheet(null); bpSound('back'); };
  const reset = () => { setQuery(''); setSort('relevance'); setTags([]); setLang(''); setAge(''); };

  useBpHandler((a) => {
    if (sheet) {
      if (a === 'back') { closeSheet(); return true; }
      return false;
    }
    if (a === 'search') { search(); return true; }
    if (a === 'secondary' && filtering) { reset(); bpSound('back'); return true; }
    return false;
  }, active);

  const sortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label || 'Сортировка';
  const shown = results ? results.slice(0, limit) : null;

  return (
    <div className="bp-screen">
      <div className="bp-toolbar">
        <button type="button" className={`bp-chip bp-search-chip wide ${query ? 'on' : ''}`} onClick={search} data-bp-autofocus={!query || undefined}>
          <Search size={18} /> {query ? `«${query}»` : 'Найти игру в каталоге'} <Glyph k="search" pad={bp.pad} />
        </button>
        <button type="button" className={`bp-chip ${sort !== 'relevance' ? 'on' : ''}`} onClick={() => setSheet('sort')}>
          <ArrowDownUp size={18} /> {sort === 'relevance' ? 'Сортировка' : sortLabel}
        </button>
        <button type="button" className={`bp-chip ${tags.length ? 'on' : ''}`} onClick={() => setSheet('tags')}>
          <Tags size={18} /> {tags.length ? (tags.length === 1 ? tags[0] : `Теги: ${tags.length}`) : 'Жанры и теги'}
        </button>
        <button type="button" className={`bp-chip ${lang ? 'on' : ''}`} onClick={() => setSheet('lang')}>
          <Globe size={18} /> {lang || 'Язык'}
        </button>
        <button type="button" className={`bp-chip ${age ? 'on' : ''}`} onClick={() => setSheet('age')}>
          <Shield size={18} /> {age || 'Возраст'}
        </button>
        {filtering ? (
          <button type="button" className="bp-chip" onClick={reset}><X size={18} /> Сбросить <Glyph k="secondary" pad={bp.pad} /></button>
        ) : null}
        <span className="bp-count">{filtering ? (results ? `Найдено: ${results.length}` : '') : 'Новое в каталоге'}</span>
      </div>

      {shown === null ? <Spinner label={filtering ? 'Подбираем игры…' : 'Загружаем каталог…'} /> : shown.length === 0 ? (
        <Empty>{error ? 'Каталог не загрузился — проверьте подключение' : 'Ничего не найдено — измените поиск или фильтры'}</Empty>
      ) : (
        <>
          <div className="bp-grid">
            {shown.map((g) => (
              <GameTile
                key={g.ID}
                focusKey={`cat-${g.ID}`}
                game={g}
                sub={g.developer || null}
                badge={g.is_adult ? '18+' : null}
                onClick={() => bp.openGame(g.ID)}
              />
            ))}
          </div>
          {results && results.length > limit ? (
            <button type="button" className="bp-btn bp-more" onClick={() => setLimit((l) => l + PAGE)}>
              Показать ещё ({results.length - limit})
            </button>
          ) : null}
        </>
      )}

      {sheet === 'sort' ? (
        <PickSheet
          title="Сортировка"
          options={SORT_OPTIONS.map((o) => ({ id: o.value, label: o.label }))}
          selected={[sort]}
          onPick={(id) => { setSort(id as SortKey); setSheet(null); }}
          onClose={closeSheet}
        />
      ) : null}
      {sheet === 'tags' ? (
        <PickSheet
          title="Жанры и теги — игры со всеми отмеченными"
          multi
          options={tagList.map((t) => ({ id: t, label: t }))}
          selected={tags}
          onPick={(id) => setTags((cur) => (cur.includes(id) ? cur.filter((t) => t !== id) : [...cur, id]))}
          onClear={() => setTags([])}
          onClose={closeSheet}
        />
      ) : null}
      {sheet === 'lang' ? (
        all ? (
          <PickSheet
            title="Язык игры"
            options={[{ id: '', label: 'Любой' }, ...langs]}
            selected={[lang]}
            onPick={(id) => { setLang(id); setSheet(null); }}
            onClose={closeSheet}
          />
        ) : <div className="bp-layer" data-bp-scope><Spinner label="Собираем языки…" /></div>
      ) : null}
      {sheet === 'age' ? (
        <PickSheet
          title="Возрастной рейтинг"
          options={[{ id: '', label: 'Любой' }, ...AGE_RATINGS.map((r) => ({ id: r, label: r }))]}
          selected={[age]}
          onPick={(id) => { setAge(id); setSheet(null); }}
          onClose={closeSheet}
        />
      ) : null}
    </div>
  );
}
