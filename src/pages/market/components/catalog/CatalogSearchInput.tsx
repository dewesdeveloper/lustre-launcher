import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Search, X, CornerDownLeft } from 'lucide-react';
import { compileQuery, scoreGame } from '../../../../utils/gameSearch';

const MAX_SUGGESTIONS = 6;
/** пауза после последней буквы, прежде чем считать подсказки */
const SUGGEST_DELAY = 150;

interface CatalogSearchInputProps {
  /** применённый к каталогу запрос */
  value: string;
  /** применить запрос к каталогу (Enter, «Все результаты», очистка) */
  onApply: (value: string) => void;
  /**
   * Игры, среди которых искать подсказки (уже без скрытых настройками магазина).
   * Не переданы (админка, где игр немного) — запрос применяется сразу на каждую букву.
   */
  games?: any[];
  onOpenGame?: (game: any) => void;
}

/**
 * Поле поиска каталога. Раньше каталог пересчитывался на каждую букву: поиск с опечатками,
 * фильтры и сортировка по 17 000 игр — лаунчер подвисал при наборе. Теперь каталог
 * фильтруется по Enter, а пока пользователь печатает — до шести подсказок с обложками
 * (считаются после короткой паузы в наборе).
 */
export default function CatalogSearchInput({ value, onApply, games, onOpenGame = () => {} }: CatalogSearchInputProps) {
  const live = !games;
  const [draft, setDraft] = useState(value);
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLFormElement>(null);

  // запрос сменили снаружи (сброс фильтров, ?q= из поиска в шапке) — показываем его в поле
  useEffect(() => { setDraft(value); }, [value]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(draft.trim()), SUGGEST_DELAY);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const suggestions = useMemo(() => {
    // подсказки не нужны, пока поле закрыто или запрос уже применён к каталогу
    if (live || !open || !debounced || debounced === value.trim()) return [];
    const compiled = compileQuery(debounced);
    const scored: { g: any; s: number }[] = [];
    for (const g of games ?? []) {
      const s = scoreGame(g, compiled);
      if (s > 0) scored.push({ g, s });
    }
    return scored.sort((a, b) => b.s - a.s).slice(0, MAX_SUGGESTIONS).map((x) => x.g);
  }, [live, open, debounced, value, games]);

  useEffect(() => setActive(-1), [debounced]);

  const apply = (q: string) => {
    onApply(q);
    setOpen(false);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (active >= 0 && suggestions[active]) { setOpen(false); onOpenGame(suggestions[active]); }
    else apply(draft.trim());
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (open && draft.trim() !== value.trim()) { setOpen(false); return; }
      setDraft('');
      apply('');
      return;
    }
    if (!suggestions.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % (suggestions.length + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i <= 0 ? suggestions.length : i - 1)); }
  };

  const typing = draft.trim() !== value.trim();
  const showList = !live && open && typing && draft.trim().length > 0;
  const waiting = debounced !== draft.trim();

  return (
    <form ref={boxRef} role="search" onSubmit={onSubmit} className="relative flex-1 min-w-[220px]">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" size={16} />
      <input
        type="search"
        data-search-hotkey="page"
        placeholder="Поиск по названию, разработчику, издателю…"
        className="tl-field with-icon pr-9"
        value={draft}
        onChange={(e) => { setDraft(e.target.value); setOpen(true); if (live) onApply(e.target.value); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        aria-expanded={showList}
        autoComplete="off"
      />
      {(draft || value) && (
        <button
          type="button"
          onClick={() => { setDraft(''); apply(''); }}
          aria-label="Очистить поиск"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-white"
        >
          <X size={14} />
        </button>
      )}
      {showList && (
        <div className="absolute left-0 right-0 top-full z-[60] mt-1 border border-[var(--line-2)] bg-[var(--panel)] p-1 shadow-[0_0_24px_rgb(var(--accent-rgb)/.25)]">
          {waiting && suggestions.length === 0 ? (
            <p className="tl-term px-3 py-2 text-[14px] text-[var(--muted)]">Ищем…</p>
          ) : suggestions.length === 0 ? (
            <p className="tl-term px-3 py-2 text-[14px] text-[var(--muted)]">Ничего не нашлось</p>
          ) : (
            suggestions.map((g, i) => (
              <button
                key={g.ID}
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => { setOpen(false); onOpenGame(g); }}
                className={`flex w-full items-center gap-3 px-2 py-1.5 text-left transition-colors ${active === i ? 'bg-accent/15' : 'hover:bg-accent/[0.08]'}`}
              >
                {g.header_image
                  ? <img src={g.header_image} alt="" loading="lazy" className="h-9 w-[76px] shrink-0 border border-[var(--line)] object-cover" />
                  : <span className="h-9 w-[76px] shrink-0 border border-[var(--line)] bg-black/30" />}
                <span className="min-w-0">
                  <span className="block truncate tl-head text-[10px] font-bold uppercase tracking-[0.08em] text-white">{g.title}</span>
                  {g.developer && <span className="block truncate tl-term text-[13px] text-[var(--muted)]">{g.developer}</span>}
                </span>
              </button>
            ))
          )}
          <button
            type="submit"
            onMouseEnter={() => setActive(suggestions.length)}
            className={`mt-1 flex w-full items-center justify-between border-t border-[var(--line)] px-3 py-2 tl-head text-[10px] font-bold uppercase tracking-[0.1em] transition-colors ${active === suggestions.length ? 'text-accent' : 'text-[var(--muted)] hover:text-white'}`}
          >
            Показать все результаты <span className="flex items-center gap-1">Enter <CornerDownLeft size={12} /></span>
          </button>
        </div>
      )}
    </form>
  );
}
