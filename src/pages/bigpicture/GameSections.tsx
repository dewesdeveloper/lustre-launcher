// Разделы страницы игры — те же блоки, что в обычном интерфейсе (описание, достижения,
// требования, режимы, детали, «Играть вместе», сообщество, отзывы), крупнее под телевизор.
// Заголовок каждого раздела — точка фокуса: крестовина идёт по разделам, длинный текст
// прокручивается (BigPicture.tsx), правый стик крутит страницу плавно.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Game } from '../market/types';
import { safeHtml } from '../../utils/safeHtml';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import AchievementsSection from '../../components/achievements/AchievementsSection';
import { RequirementList } from '../market/components/details/RequirementsList';
import GameModes from '../market/components/details/GameModes';
import DetailsCard from '../market/components/details/DetailsCard';
import PlayTogetherBlock from '../market/components/details/PlayTogetherBlock';
import GameCommunitySection from '../../components/GameCommunitySection';
import GameReviews from '../../components/GameReviews';

const formatDate = (s: string) => {
  if (!s) return '';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('ru-RU', { year: 'numeric', month: 'long', day: 'numeric' });
};

function Sec({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bp-sec">
      <h2 className="bp-sec-head" tabIndex={0} data-bp-section>{title}</h2>
      <div className="bp-sec-body">{children}</div>
    </section>
  );
}

export default function GameSections({ game, installedId, playtimeMs }: { game: Game; installedId?: string; playtimeMs: number }) {
  const { user } = useAuth();
  const { getLibrary } = useSettings();
  const [descOpen, setDescOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  // заголовки встроенных блоков (достижения, режимы, сообщество, отзывы) — тоже точки фокуса;
  // блоки догружаются, поэтому следим за изменениями
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const mark = () => box.querySelectorAll<HTMLElement>('.bp-legacy .tl-sec-head').forEach((h) => {
      if (h.hasAttribute('data-bp-section')) return;
      h.tabIndex = 0;
      h.setAttribute('data-bp-section', '');
    });
    mark();
    const mo = new MutationObserver(mark);
    mo.observe(box, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  const [showCommunity, setShowCommunity] = useState(false);
  const hideCommunity = getLibrary().hide_community_content && !showCommunity;

  const minReq = game.requirements?.find((r) => r.type === 'minimum');
  const maxReq = game.requirements?.find((r) => r.type === 'recommended');
  let modes: Record<string, boolean> = {};
  try { modes = typeof game.features === 'string' ? JSON.parse(game.features || '{}') : (game.features as any) || {}; } catch { /* пусто */ }
  const hasModes = Object.values(modes).some(Boolean);
  const descLong = (game.description || '').length + (game.about_game || '').length > 1800;

  return (
    <div className="bp-sections" ref={boxRef}>
      <div className="bp-sections-main">
        {game.description || game.about_game ? (
          <Sec title="Об игре">
            <div className={`bp-desc game-content ${descLong && !descOpen ? 'cut' : ''}`}>
              {game.description ? <div dangerouslySetInnerHTML={{ __html: safeHtml(game.description) }} /> : null}
              {game.about_game ? <div className="bp-desc-more" dangerouslySetInnerHTML={{ __html: safeHtml(game.about_game) }} /> : null}
            </div>
            {descLong ? (
              <button type="button" className="bp-btn ghost" onClick={() => setDescOpen((v) => !v)}>
                <ChevronDown className={descOpen ? 'rotate-180' : ''} /> {descOpen ? 'Свернуть' : 'Показать полностью'}
              </button>
            ) : null}
          </Sec>
        ) : null}

        <div className="bp-legacy">
          <AchievementsSection gameId={Number(game.ID)} gameTitle={game.title} installedId={installedId} className="" />
        </div>

        {minReq || maxReq ? (
          <Sec title="Системные требования">
            <div className="bp-req bp-legacy">
              {minReq ? <div className="tl-panel p-5"><h3 className="tl-head text-[11px] font-bold uppercase text-accent mb-4">Минимальные</h3><RequirementList req={minReq} /></div> : null}
              {maxReq ? <div className="tl-panel p-5"><h3 className="tl-head text-[11px] font-bold uppercase text-cyan mb-4">Рекомендуемые</h3><RequirementList req={maxReq} /></div> : null}
            </div>
          </Sec>
        ) : null}

        {hasModes ? <div className="bp-legacy"><GameModes gameModes={modes} /></div> : null}

        {hideCommunity ? (
          <button type="button" className="bp-btn ghost" onClick={() => setShowCommunity(true)}>
            Показать отзывы и комментарии сообщества
          </button>
        ) : (
          <div className="bp-legacy">
            <GameCommunitySection gameId={game.ID} gameTitle={game.title} />
            <div className="mt-10"><GameReviews gameId={game.ID} /></div>
          </div>
        )}
      </div>

      <aside className="bp-sections-side bp-legacy">
        {user ? <PlayTogetherBlock gameId={game.ID} title={game.title} /> : null}
        <DetailsCard game={game} formatDate={formatDate} playtimeMs={playtimeMs} />
      </aside>
    </div>
  );
}
