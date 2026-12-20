import { HardDrive, LayoutGrid, List, X } from 'lucide-react';
import { SORT_OPTIONS, PLAYED_OPTIONS, DEFAULT_VIEW_PREFS, type LibraryViewPrefs } from '../libraryView';
export type LibraryTab = 'all' | 'installed' | 'favorites' | 'collections';

interface Props {
  count: number;
  filter: LibraryTab;
  onFilterChange: (filter: LibraryTab) => void;
  search: string;
  onSearchChange: (value: string) => void;
  pageSize: number;
  onChangePageSize: (size: number) => void;
  onOpenDownloads: () => void;
  /** «Добавить игру с ПК» — только в лаунчере */
  onAddLocal?: () => void;
  /** вид (сетка или список), сортировка и фильтры списка игр */
  prefs: LibraryViewPrefs;
  onPrefsChange: (prefs: LibraryViewPrefs) => void;
  /** теги игр библиотеки для фильтра */
  tags: { id: number; name: string; count: number }[];
}

const LibraryToolbar = ({
  count,
  filter,
  onFilterChange,
  search,
  onSearchChange,
  pageSize,
  onChangePageSize,
  onOpenDownloads,
  onAddLocal,
  prefs,
  onPrefsChange,
  tags,
}: Props) => {
  const set = (patch: Partial<LibraryViewPrefs>) => onPrefsChange({ ...prefs, ...patch });
  const filtered = prefs.tag !== 0 || prefs.played !== 'any' || prefs.sort !== DEFAULT_VIEW_PREFS.sort;
  const viewBtn = (view: LibraryViewPrefs['view'], title: string, Icon: typeof List) => (
    <button
      type="button"
      className={`tl-tab ${prefs.view === view ? 'active' : ''}`}
      style={{ padding: '8px 11px' }}
      onClick={() => set({ view })}
      title={title}
      aria-label={title}
      aria-pressed={prefs.view === view}
    >
      <Icon size={15} />
    </button>
  );
  return (
  <>
    <div className="tl-sec-head">
      <span className="bar" />
      <h2>БИБЛИОТЕКА</h2>
      <span className="count">// {count} игр</span>
      <span className="line" />
      <span className="tag">OWNED</span>
    </div>

    <div className="tl-toolbar">
      <div className="tl-tabs">
        <button className={`tl-tab ${filter === 'all' ? 'active' : ''}`} onClick={() => onFilterChange('all')}>
          Все
        </button>
        <button className={`tl-tab ${filter === 'installed' ? 'active' : ''}`} onClick={() => onFilterChange('installed')}>
          Установленные
        </button>
        <button className={`tl-tab ${filter === 'favorites' ? 'active' : ''}`} onClick={() => onFilterChange('favorites')}>
          Избранное
        </button>
        <button className={`tl-tab ${filter === 'collections' ? 'active' : ''}`} onClick={() => onFilterChange('collections')}>
          Коллекции
        </button>
        <button className="tl-tab" onClick={onOpenDownloads}>
          Загрузки
        </button>
      </div>

      {onAddLocal && (
        <button
          type="button"
          className="tl-btn ghost shrink-0"
          onClick={onAddLocal}
          title="Игра уже установлена на компьютере без лаунчера — укажите её exe"
        >
          <HardDrive size={14} /> Добавить игру с ПК
        </button>
      )}

      {/* поиск и размер страницы относятся к списку игр — на вкладке коллекций не нужны */}
      {filter !== 'collections' && (
        <>
          <input
            type="text"
            className="tl-field"
            style={{ flex: 1, minWidth: 220, maxWidth: 380 }}
            data-search-hotkey="page"
            placeholder="Поиск по библиотеке…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />

          <select
            className="tl-select"
            value={pageSize}
            onChange={(e) => onChangePageSize(Number(e.target.value))}
            title="Количество игр на странице"
          >
            {[10, 20, 30, 50].map(n => (
              <option key={n} value={n}>По {n}</option>
            ))}
          </select>
        </>
      )}
    </div>

    {/* сортировка, фильтры и вид — только для списка игр */}
    {filter !== 'collections' && (
      <div className="tl-toolbar">
        <select className="tl-select" value={prefs.sort} onChange={(e) => set({ sort: e.target.value as LibraryViewPrefs['sort'] })} title="Сортировка">
          {SORT_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>

        <select
          className="tl-select"
          value={prefs.tag}
          onChange={(e) => set({ tag: Number(e.target.value) })}
          title="Тег"
          disabled={tags.length === 0 && prefs.tag === 0}
          style={{ maxWidth: 260 }}
        >
          <option value={0}>Все теги</option>
          {/* выбранный тег, которого уже нет в библиотеке, — чтобы фильтр было видно и можно было сбросить */}
          {prefs.tag !== 0 && !tags.some((t) => t.id === prefs.tag) && <option value={prefs.tag}>Тег #{prefs.tag} (0)</option>}
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.count})</option>)}
        </select>

        <select className="tl-select" value={prefs.played} onChange={(e) => set({ played: e.target.value as LibraryViewPrefs['played'] })} title="Запуски">
          {PLAYED_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>

        {filtered && (
          <button
            type="button"
            className="tl-btn ghost"
            onClick={() => set({ sort: DEFAULT_VIEW_PREFS.sort, tag: 0, played: 'any' })}
            title="Сбросить сортировку и фильтры"
          >
            <X size={13} /> Сбросить
          </button>
        )}

        <span className="spacer" />

        <div className="tl-tabs" role="group" aria-label="Вид списка игр">
          {viewBtn('grid', 'Плиткой', LayoutGrid)}
          {viewBtn('list', 'Списком', List)}
        </div>
      </div>
    )}
  </>
  );
};

export default LibraryToolbar;
