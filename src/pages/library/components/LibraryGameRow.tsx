import { Heart, Trash2, HardDrive } from 'lucide-react';
import type { LibraryEntry } from '../types';
import { startCoverFlight } from '../../../utils/coverFlight';
import { formatPlaytime } from '../../../utils/playtime';

interface Props {
  entry: LibraryEntry;
  installed: boolean;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onRemove: () => void;
}

const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDate = (s?: string) => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? dateFmt.format(t) : '';
};

/** Игра в библиотеке строкой — вид «Список» */
const LibraryGameRow = ({ entry, installed, onOpen, onToggleFavorite, onRemove }: Props) => {
  const game = entry.game;
  const lastPlayed = fmtDate(entry.last_played_at);
  const played = (entry.playtime_ms || 0) > 0;
  return (
    // ширину берём у самого списка (@container), а не у окна: рядом может быть боковая панель и сводка
    <div className="@container">
    <article
      className="tl-panel group flex items-center gap-3 @md:gap-4 p-2.5 pr-3 @md:pr-4 cursor-pointer transition-colors hover:border-[var(--line-2)]"
      onClick={(e) => { startCoverFlight(e.currentTarget.querySelector('img')); onOpen(); }}
    >
      <div className="hidden @sm:block w-[96px] h-[45px] @lg:w-[136px] @lg:h-[64px] shrink-0 overflow-hidden bg-[#0f0a17]">
        {game?.header_image ? (
          <img src={game.header_image} alt={game.title} loading="lazy" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full grid place-items-center tl-term tl-muted text-[11px]">Нет изображения</div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="truncate min-w-0 text-white text-[15px] font-semibold">{game?.title || 'Неизвестная игра'}</h3>
          {game?.age_rating && <span className="tl-chip nsfw shrink-0">{game.age_rating}+</span>}
          {installed && (
            <span className="tl-chip ok shrink-0 inline-flex items-center gap-1" title="Установлена">
              <HardDrive size={10} /><span className="hidden @lg:inline"> УСТАНОВЛЕНА</span>
            </span>
          )}
        </div>
        <div className="truncate tl-term tl-muted text-[13px]">{game?.developer || '—'}</div>
        {!!game?.tags?.length && (
          <div className="mt-1 truncate tl-term text-[12px] text-[var(--muted-2)]">
            {game.tags.slice(0, 4).map((t) => t.name).join(' · ')}
          </div>
        )}
      </div>

      <div className="hidden @xl:flex flex-col items-end shrink-0 w-[150px] tl-term text-[13px]">
        <span className={played ? 'text-white' : 'tl-muted'}>{played ? formatPlaytime(entry.playtime_ms) : 'Не запускалась'}</span>
        {lastPlayed && <span className="text-[var(--muted-2)] text-[12px]">запуск: {lastPlayed}</span>}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }}
          className="tl-btn"
          style={{ padding: '7px 9px' }}
          title={entry.favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
        >
          <Heart size={13} className={entry.favorite ? 'fill-yellow-400 text-yellow-400' : ''} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="tl-btn ghost"
          style={{ padding: '7px 9px' }}
          title="Удалить из библиотеки"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </article>
    </div>
  );
};

export default LibraryGameRow;
