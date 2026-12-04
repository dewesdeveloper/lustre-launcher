import { RefreshCw } from 'lucide-react';
import type { Game } from '../../types';
import { sourceUpdatedMs } from '../../../../utils/sourceVersions';

// Свежее обновление (меньше недели) выделяется пометкой «Новое»
const FRESH_MS = 7 * 24 * 60 * 60 * 1000;

const agoRu = (ms: number) => {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'вчера';
  const n = days % 100;
  const w = n % 10 === 1 && n !== 11 ? 'день' : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14) ? 'дня' : 'дней';
  if (days < 31) return `${days} ${w} назад`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months} мес. назад` : `${Math.floor(days / 365)} г. назад`;
};

/**
 * Когда игра обновлялась в каталоге: появилась самая свежая версия раздачи (или страница на
 * itch.io обновилась позже). Отдельным блоком под кнопками — в «Деталях» строка терялась.
 */
const GameUpdateBlock = ({ game }: { game: Game }) => {
  let ms = 0;
  let version = '';
  for (const s of game.sources || []) {
    const t = sourceUpdatedMs(s);
    if (t > ms) { ms = t; version = s.origin_version || ''; }
  }
  const itchMs = game.itch_sync?.page_updated_at ? Date.parse(game.itch_sync.page_updated_at) || 0 : 0;
  if (itchMs > ms) { ms = itchMs; version = game.itch_sync?.version || ''; }
  if (!ms) return null;
  const fresh = Date.now() - ms < FRESH_MS;
  const date = new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className={`tl-panel p-4 flex items-start gap-3 ${fresh ? 'border-emerald-400/50' : ''}`}>
      <span className={`w-10 h-10 shrink-0 grid place-items-center border ${fresh ? 'border-emerald-400/60 text-emerald-300 bg-emerald-400/10' : 'border-[var(--line-2)] text-accent bg-[rgb(var(--accent-rgb)/.08)]'}`}>
        <RefreshCw size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 tl-head text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--muted)]">
          Последнее обновление
          {fresh && (
            <span className="border border-emerald-400/70 bg-emerald-400/15 px-1.5 py-0.5 text-[9px] tracking-[0.14em] text-emerald-300">Новое</span>
          )}
        </p>
        <p className="text-white text-[17px] font-semibold mt-1">{date}</p>
        <p className="tl-term text-[14px] tl-muted mt-0.5 break-words">
          {agoRu(ms)}{version ? ` · версия ${version}` : ''}
        </p>
      </div>
    </div>
  );
};

export default GameUpdateBlock;
