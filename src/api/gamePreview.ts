import { useEffect, useState } from 'react';
import api from './index';
import { RecentGames } from '../utils/recentGames';

/** Сводка оценки игры: два счётчика + процент положительных */
export interface GameRatingSummary {
  positive_count: number;
  negative_count: number;
  total: number;
  /** null — отзывов ещё нет */
  percent: number | null;
}

const TTL = 5 * 60_000;
const cache = new RecentGames<{ at: number; data: GameRatingSummary }>(512);

/**
 * Оценка пользователей для всплывающей карточки в каталоге.
 * Ответ кэшируется: одна игра тянет сводку один раз за 5 минут.
 */
export async function getGameRatingSummary(gameId: number): Promise<GameRatingSummary | null> {
  if (!gameId) return null;

  const hit = cache.get(gameId);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  try {
    const res = await api.get(`/reviews/${gameId}/summary`);
    const positive = Number(res.data?.positive_count) || 0;
    const negative = Number(res.data?.negative_count) || 0;
    const total = positive + negative;
    const data: GameRatingSummary = {
      positive_count: positive,
      negative_count: negative,
      total,
      percent: total > 0 ? Math.round((positive / total) * 100) : null,
    };
    cache.set(gameId, { at: Date.now(), data });
    return data;
  } catch {
    return cache.get(gameId)?.data ?? null;
  }
}

export interface PreviewMedia { url: string; is_video: boolean }

const mediaCache = new RecentGames<Promise<PreviewMedia[]>>(128);

/**
 * Медиа игры для превью при наведении и баннера магазина. Компактный каталог
 * (GET /games/catalog?v=2) медиа не содержит — 10+ МБ ссылок на 17 000 игр, а нужны они
 * только у одной карточки, на которую навели. Берём у самой игры, сохраняем 128 последних превью.
 */
export function getGameMedia(gameId: number): Promise<PreviewMedia[]> {
  if (!gameId) return Promise.resolve([]);
  let p = mediaCache.get(gameId);
  if (!p) {
    p = api.get(`/games/${gameId}`)
      .then((res) => (Array.isArray(res.data?.media) ? res.data.media : [])
        .filter((m: any) => m && m.url)
        .slice(0, 4)
        .map((m: any) => ({ url: String(m.url), is_video: !!m.is_video })))
      .catch(() => {
        if (p) mediaCache.deleteIfCurrent(gameId, p); // сбой сети — в следующий раз попробуем снова
        return [];
      });
    mediaCache.set(gameId, p);
  }
  return p;
}

/** Медиа карточки: из самой карточки (обычный каталог) или догружаем, когда enabled */
export function useGameMedia(game: any, enabled: boolean): PreviewMedia[] {
  const own = Array.isArray(game?.media) ? (game.media as PreviewMedia[]) : null;
  const id = Number(game?.ID ?? game?.id) || 0;
  const [loaded, setLoaded] = useState<{ id: number; media: PreviewMedia[] } | null>(null);
  useEffect(() => {
    if (own || !enabled || !id) return;
    let alive = true;
    getGameMedia(id).then((media) => { if (alive) setLoaded({ id, media }); });
    return () => { alive = false; };
  }, [own, enabled, id]);
  return own ?? (loaded?.id === id ? loaded.media : []);
}
