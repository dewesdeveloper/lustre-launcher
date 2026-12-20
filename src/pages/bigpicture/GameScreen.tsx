import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, ExternalLink, Heart, Loader2, Pause, Play, Plus, Wrench } from 'lucide-react';
import api from '../../api';
import type { Game, InstalledGame } from '../library/types';
import { findInstalled } from '../../utils/installedMatch';
import { formatPlaytime } from '../../utils/playtime';
import { gameBannerFallback, gameBannerUrl } from '../../utils/gameBanner';
import { launchGameWithChecks } from '../../utils/launchResult';
import { beforeLaunch } from '../../api/cloudSaves';
import { notifyLibraryChanged } from '../../utils/libraryEvents';
import { useDialog } from '../../components/Dialogs';
import { useGameDownload } from '../../hooks/useGameDownload';
import { useInstallFlow } from '../../context/InstallFlowContext';
import { LOCAL_INSTALL_STATUS_EVENT, type RemoteInstallState } from '../../api/remoteInstall';
import { useBp, useBpHandler } from './context';
import { useGameRunning } from './input';
import { markBpNavigation } from './store';
import { BpImg, Spinner } from './ui';
import MediaSlider from './MediaSlider';
import GameSections from './GameSections';
import { bpSound } from './sounds';
import type { Game as CatalogGame, GameMedia } from '../market/types';

type LibInfo = { favorite: boolean; playtime_ms?: number; last_played_at?: string } | null;

const strip = (html: string) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export default function GameScreen({ gameId, active }: { gameId: number; active: boolean }) {
  const bp = useBp();
  const dlg = useDialog();
  const navigate = useNavigate();
  const flow = useInstallFlow();
  const electron = (window as any).electron;
  const [game, setGame] = useState<Game | null>(null);
  const [failed, setFailed] = useState(false);
  const [lib, setLib] = useState<LibInfo | undefined>(undefined);
  const [installed, setInstalled] = useState<InstalledGame | null>(null);
  const [launching, setLaunching] = useState(false);
  const [pickSource, setPickSource] = useState(false);
  const [starting, setStarting] = useState(false);
  const dl = useGameDownload(gameId);
  const gameRunning = useGameRunning();
  const pendingInstall = useRef(0);

  const refreshInstalled = useCallback(() => {
    if (!game) return;
    electron?.installedGames?.()
      .then((list: InstalledGame[]) => setInstalled(findInstalled(game.ID ?? gameId, game.title, list || [])))
      .catch(() => {});
  }, [electron, game, gameId]);

  useEffect(() => {
    let alive = true;
    setGame(null); setFailed(false); setLib(undefined);
    api.get(`/games/${gameId}`)
      .then((res) => alive && setGame(res.data))
      .catch(() => alive && setFailed(true));
    api.get('/library/')
      .then((res) => {
        if (!alive) return;
        const e = (Array.isArray(res.data) ? res.data : []).find((x: any) => Number(x.game_id) === gameId);
        setLib(e ? { favorite: !!e.favorite, playtime_ms: e.playtime_ms, last_played_at: e.last_played_at } : null);
      })
      .catch(() => alive && setLib(null));
    return () => { alive = false; };
  }, [gameId]);

  useEffect(() => { refreshInstalled(); }, [refreshInstalled]);
  // установка закончилась или игра закрылась — статус «установлена» и время могли измениться
  useEffect(() => {
    const off = electron?.onInstallProgress?.((p: { phase: string }) => { if (p.phase === 'done') refreshInstalled(); });
    return () => { if (typeof off === 'function') off(); };
  }, [electron, refreshInstalled]);
  useEffect(() => { if (!gameRunning) refreshInstalled(); }, [gameRunning, refreshInstalled]);

  // итог загрузки, поставленной отсюда (её запускает страница игры обычного интерфейса)
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { installId: number; status: string; error?: string };
      if (!d || d.installId !== pendingInstall.current) return;
      pendingInstall.current = 0;
      setStarting(false);
      bp.toast(d.status === 'started' ? 'Загрузка началась — игра установится сама' : `Не удалось начать загрузку${d.error ? `: ${d.error}` : ''}`);
    };
    window.addEventListener(LOCAL_INSTALL_STATUS_EVENT, on);
    return () => window.removeEventListener(LOCAL_INSTALL_STATUS_EVENT, on);
  }, [bp]);

  const play = async () => {
    if (!installed?.id || launching) return;
    setLaunching(true);
    try {
      await beforeLaunch(gameId, installed.installPath, dlg.confirm);
      if (await launchGameWithChecks(installed.id, dlg)) { bpSound('launch'); refreshInstalled(); }
    } finally {
      setTimeout(() => setLaunching(false), 1500);
    }
  };

  const toggleFavorite = async () => {
    try {
      const res = await api.post('/library/favorite', { game_id: gameId });
      setLib((l) => (l ? { ...l, favorite: !!res.data.favorite } : l));
      notifyLibraryChanged();
    } catch { bp.toast('Не удалось изменить избранное'); }
  };

  const addToLibrary = async () => {
    try {
      await api.post('/library/add', { game_id: gameId });
      setLib({ favorite: false });
      notifyLibraryChanged();
      bp.toast('Игра добавлена в библиотеку');
    } catch { bp.toast('Не удалось добавить игру'); }
  };

  const sources = game?.sources?.length ? game.sources : [];
  const canDownload = !!electron?.torrentList && (sources.length > 0 || !!game?.magnet_uri);

  // Загрузка: та же, что с телефона — страница игры обычного интерфейса (под режимом) запускает её
  // выбранным источником со всеми проверками, а после загрузки лаунчер ставит игру сам
  const download = async (sourceIndex: number) => {
    setPickSource(false);
    setStarting(true);
    await api.post('/library/add', { game_id: gameId }).catch(() => { /* уже в библиотеке */ });
    if (lib === null) setLib({ favorite: false });
    notifyLibraryChanged();
    const installId = -Date.now();
    pendingInstall.current = installId;
    const state: RemoteInstallState = { remoteInstall: { install_id: installId, game_id: gameId, source_index: sourceIndex, game_title: game?.title } };
    markBpNavigation();
    navigate(`/library/games/${gameId}`, { state });
    // ответа нет (страница не открылась) — не держим кнопку заблокированной
    setTimeout(() => { if (pendingInstall.current === installId) { pendingInstall.current = 0; setStarting(false); } }, 20_000);
  };

  const onDownload = () => {
    if (sources.length > 1) setPickSource(true);
    else void download(sources.length === 1 ? 0 : -1);
  };

  useBpHandler((a) => {
    if (a === 'back' && pickSource) { setPickSource(false); bpSound('back'); return true; }
    if (a === 'secondary' && lib) { void toggleFavorite(); return true; }
    return false;
  }, active);

  if (failed) return <div className="bp-screen"><p className="bp-empty">Не удалось загрузить игру</p></div>;
  if (!game) return <Spinner label="Загружаем игру…" />;

  const playtime = Math.max(Number(lib?.playtime_ms) || 0, installed?.playtimeMs || 0);
  const lastPlayed = lib?.last_played_at ? new Date(lib.last_played_at) : installed?.lastPlayedAt ? new Date(installed.lastPlayedAt) : null;
  const about = strip(game.description || game.about_game).slice(0, 420);
  const media = ((game as Game & { media?: GameMedia[] }).media) || [];

  let primary: ReactElement;
  if (installed) {
    primary = (
      <button type="button" className="bp-btn primary" data-bp-autofocus onClick={play} disabled={launching || gameRunning}>
        {launching ? <Loader2 className="animate-spin" /> : <Play className="fill-current" />}
        {gameRunning ? 'Игра запущена' : launching ? 'Запускаем…' : 'Играть'}
      </button>
    );
  } else if (dl.kind === 'downloading' || dl.kind === 'paused' || dl.kind === 'error') {
    primary = (
      <button
        type="button"
        className="bp-btn primary"
        data-bp-autofocus
        onClick={() => (dl.kind === 'downloading' ? electron?.torrentPause?.(dl.downloadId) : electron?.torrentResume?.(dl.downloadId))}
      >
        {dl.kind === 'downloading' ? <Pause /> : <Play className="fill-current" />}
        {dl.kind === 'downloading' ? `Загрузка ${dl.percent}% — пауза` : dl.kind === 'paused' ? `Пауза ${dl.percent}% — продолжить` : 'Ошибка — повторить'}
      </button>
    );
  } else if (dl.kind === 'downloaded') {
    primary = (
      <button type="button" className="bp-btn primary" data-bp-autofocus onClick={() => void flow?.install(dl.downloadId, dl.name || game.title)}>
        <Wrench /> Установить
      </button>
    );
  } else if (dl.kind === 'installing') {
    primary = (
      <button type="button" className="bp-btn primary" data-bp-autofocus disabled>
        <Loader2 className="animate-spin" /> {dl.queued ? 'В очереди на установку' : dl.percent >= 0 ? `Установка ${dl.percent}%` : 'Установка…'}
      </button>
    );
  } else if (canDownload) {
    primary = (
      <button type="button" className="bp-btn primary" data-bp-autofocus onClick={onDownload} disabled={starting}>
        {starting ? <Loader2 className="animate-spin" /> : <Download />} {starting ? 'Ставим на загрузку…' : 'Скачать'}
      </button>
    );
  } else {
    primary = (
      <button type="button" className="bp-btn primary" data-bp-autofocus onClick={() => bp.exit(`/games/${gameId}`)}>
        <ExternalLink /> Страница игры
      </button>
    );
  }

  const progress = dl.kind === 'downloading' || dl.kind === 'paused' || dl.kind === 'installing' ? Math.max(0, dl.percent) : null;

  return (
    <div className="bp-game">
      <div className="bp-game-hero">
        <BpImg src={gameBannerUrl(game)} fallback={gameBannerFallback(game)} />
      </div>
      <div className="bp-game-body">
        <h1 className="bp-game-title">{game.title}</h1>
        <div className="bp-game-meta">
          {game.developer ? <span>{game.developer}</span> : null}
          {game.release_date ? <span>{String(game.release_date).slice(0, 4)}</span> : null}
          {game.age_rating ? <span className="bp-age">{String(game.age_rating).replace(/\+*$/, '+')}</span> : null}
        </div>

        <div className="bp-game-actions">
          {primary}
          {lib ? (
            <button type="button" className={`bp-btn ${lib.favorite ? 'on' : ''}`} onClick={toggleFavorite}>
              <Heart className={lib.favorite ? 'fill-current' : ''} /> {lib.favorite ? 'В избранном' : 'В избранное'}
            </button>
          ) : lib === null ? (
            <button type="button" className="bp-btn" onClick={addToLibrary}><Plus /> В библиотеку</button>
          ) : null}
          <button type="button" className="bp-btn ghost" onClick={() => bp.exit(lib ? `/library/games/${gameId}` : `/games/${gameId}`)}>
            <ExternalLink /> Обычный режим
          </button>
        </div>
        {progress != null ? <div className="bp-progress"><i style={{ width: `${progress}%` }} /></div> : null}

        <div className="bp-game-stats">
          <div><b>{installed ? 'Установлена' : 'Не установлена'}</b><span>Статус</span></div>
          <div><b>{playtime > 0 ? formatPlaytime(playtime) : '—'}</b><span>Наиграно</span></div>
          <div><b>{lastPlayed ? lastPlayed.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '—'}</b><span>Последний запуск</span></div>
        </div>

        <div className={`bp-game-cols ${media.length ? '' : 'solo'}`}>
          {media.length ? <MediaSlider media={media} active={active} /> : null}
          <div className="bp-game-info">
            {game.tags?.length ? (
              <div className="bp-tags">{game.tags.slice(0, 8).map((t) => <span key={t.id}>{t.name}</span>)}</div>
            ) : null}
            {about ? <p className="bp-about">{about}{about.length >= 420 ? '…' : ''}</p> : null}
          </div>
        </div>

        <GameSections game={game as unknown as CatalogGame} installedId={installed?.id} playtimeMs={playtime} />
      </div>

      {pickSource ? (
        <div className="bp-layer" data-bp-scope>
          <div className="bp-sheet">
            <h2>Откуда скачать</h2>
            <div className="bp-sheet-list">
              {sources.map((s, i) => (
                <button key={s.id ?? i} type="button" className="bp-row" data-bp-autofocus={i === 0 || undefined} onClick={() => void download(i)}>
                  <Download size={20} />
                  <span className="grow">{s.label || s.kind}</span>
                  {s.size ? <span className="muted">{s.size}</span> : null}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
