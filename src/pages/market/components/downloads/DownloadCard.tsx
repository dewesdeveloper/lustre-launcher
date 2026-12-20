import { startPolling } from '../../../../utils/poll';
import { useEffect, useState } from 'react';
import { Loader2, Pause, Play, Trash2, PackageOpen, CheckCircle2, AlertTriangle, Users } from 'lucide-react';
import type { Download } from '../../types';
import { formatBytes, formatSpeed, formatETA } from '../../constants';
import { formatEtaApprox, useInstallEta } from '../../../../utils/installEstimate';

interface DownloadCardProps {
  dl: Download;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRemove: (id: string) => void;
  onOpenGame?: (gameId: number) => void;
  onInstall?: (id: string) => void;
  installState?: { phase: string; percent: number; silent?: boolean; bytes?: number; queued?: boolean; scanStartedAt?: number };
  installError?: string;
  /** игра из этой загрузки уже в реестре установленных (загрузку лаунчер оставил: бонусы/DLC, выбор кряка, мастер) */
  installedGame?: { id: string; installPath: string; exePath: string | null };
  onPlay?: (id: string) => void;
}

const STATUS: Record<string, { label: string; chip: string }> = {
  downloading: { label: 'Загрузка', chip: 'age' },
  paused: { label: 'Пауза', chip: 'warn' },
  completed: { label: 'Скачано', chip: 'ok' },
  error: { label: 'Ошибка', chip: 'nsfw' },
};

/** «12:05» / «1:02:05» — сколько уже идёт проверка */
function formatElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? h + ':' : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

/** Проверка Защитником: сколько уже идёт и кнопка «Пропустить проверку» (большой архив проверяется десятки минут) */
function ScanStatus({ id, startedAt }: { id: string; startedAt?: number }) {
  const [now, setNow] = useState(() => Date.now());
  const [skipping, setSkipping] = useState(false);
  useEffect(() => {
    return startPolling(() => setNow(Date.now()), 1000, { focusDuringGame: true });
  }, []);
  const elapsed = startedAt ? now - startedAt : 0;
  const skip = async () => {
    setSkipping(true);
    const ok = await (window as any).electron?.skipDefenderScan?.(id).catch(() => false);
    if (!ok) setSkipping(false);
  };
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="tl-term text-[14px] text-white/80">
        {startedAt ? `Идёт ${formatElapsed(elapsed)}` : 'Идёт проверка'}
        {elapsed > 5 * 60_000 && ' — большие архивы Защитник проверяет долго'}
      </span>
      <button
        type="button"
        onClick={skip}
        disabled={skipping}
        title="Установка продолжится без проверки. Угрозы в раздаче не будут найдены, и итог не попадёт в карточку игры"
        className="tl-btn ghost !py-1 disabled:opacity-50"
      >
        {skipping ? 'Пропускаем…' : 'Пропустить проверку'}
      </button>
    </div>
  );
}

const DownloadCard = ({ dl, onPause, onResume, onRemove, onOpenGame, onInstall, installState, installError, installedGame, onPlay }: DownloadCardProps) => {
  const pct = Math.max(0, Math.min(dl.progress * 100, 100));
  const installing = !!installState && installState.phase !== 'done';
  // «установлено» — по реестру игр, а не только по событию 'done': оно живёт до ухода со страницы,
  // и после перезапуска у оставленной загрузки снова появлялась кнопка «Установить»
  const isInstalled = !installing && !!installedGame?.installPath;
  const installDone = installState?.phase === 'done' || isInstalled;
  const st = dl.waiting ? { label: 'Ожидание сети', chip: 'warn' }
    : dl.searching ? { label: 'Поиск раздающих', chip: 'warn' }
    : isInstalled ? { label: 'Установлено', chip: 'ok' }
    : STATUS[dl.status] || STATUS.downloading;
  const active = dl.status === 'downloading';
  // примерный процент и оставшееся время установки (у тихого установщика — по размеру игры из каталога)
  const eta = useInstallEta(installing ? installState : undefined, dl.gameId, dl.totalSize);
  const showBar = installState?.phase === 'install' && eta.percent !== null;

  return (
    <div className="tl-panel p-4">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {dl.gameId > 0 && onOpenGame ? (
              <button
                type="button"
                onClick={() => onOpenGame(dl.gameId)}
                className="tl-head text-[11px] font-bold uppercase tracking-[0.06em] text-white hover:text-accent transition-colors truncate text-left"
                title="Открыть страницу игры"
              >
                {dl.gameTitle}
              </button>
            ) : (
              <span className="tl-head text-[11px] font-bold uppercase tracking-[0.06em] text-white truncate">{dl.gameTitle}</span>
            )}
            <span className={`tl-chip ${st.chip} shrink-0`}>{st.label}</span>
          </div>
          <div className="tl-term text-[14px] tl-muted mt-1 flex flex-wrap gap-x-3">
            <span>{formatBytes(dl.downloaded)} / {formatBytes(dl.totalSize)}</span>
            {active && !dl.searching && <span>{formatSpeed(dl.downloadSpeed)}</span>}
            {active && !dl.searching && formatETA(dl.eta || 0) && <span>осталось примерно {formatETA(dl.eta || 0)}</span>}
            {dl.numPeers > 0 && <span className="inline-flex items-center gap-1"><Users size={12} /> {dl.numPeers}</span>}
          </div>
        </div>

        <div className="flex gap-1.5 shrink-0 items-center">
          {dl.status === 'completed' && onInstall && !installing && !installDone && (
            <button type="button" onClick={() => onInstall(dl.id)} className="tl-btn solid !py-1.5">
              <PackageOpen size={13} /> Установить
            </button>
          )}
          {isInstalled && installedGame!.exePath && onPlay && (
            <button type="button" onClick={() => onPlay(installedGame!.id)} className="tl-btn solid !py-1.5">
              <Play size={13} className="fill-current" /> Играть
            </button>
          )}
          {dl.status === 'completed' && installing && (
            <button
              type="button"
              disabled
              title="Установка идёт в фоне. Если открылись окна установщика (проверка файлов, DirectX, Visual C++) — завершите их."
              className="tl-btn solid !py-1.5 cursor-not-allowed opacity-60"
            >
              <Loader2 size={13} className="animate-spin" /> Идёт установка
            </button>
          )}
          {active && (
            <button type="button" onClick={() => onPause(dl.id)} className="tl-btn ghost !px-2 !py-1.5" title="Пауза" aria-label="Пауза">
              <Pause size={13} />
            </button>
          )}
          {(dl.status === 'paused' || dl.status === 'error') && (
            <button type="button" onClick={() => onResume(dl.id)} className="tl-btn ghost !px-2 !py-1.5" title="Продолжить" aria-label="Продолжить">
              <Play size={13} />
            </button>
          )}
          <button type="button" onClick={() => onRemove(dl.id)} className="tl-btn ghost !px-2 !py-1.5 hover:!text-[#ff5b8a]" title="Удалить" aria-label="Удалить">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* прогресс загрузки */}
      <div className="mt-3 flex items-center gap-3">
        <div className="flex-1 h-2 bg-white/5 border border-[var(--line)] overflow-hidden">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${pct}%`,
              background: dl.status === 'paused' ? 'var(--muted-2)' : dl.status === 'error' ? '#ff5b8a' : 'var(--pink)',
              boxShadow: active ? 'var(--glow-sm)' : undefined,
            }}
          />
        </div>
        <span className="tl-head text-[10px] font-bold text-white w-12 text-right">{pct.toFixed(pct >= 100 ? 0 : 1)}%</span>
      </div>

      {dl.files && dl.files.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {dl.files.slice(0, 4).map((f, i) => (
            <span key={i} className="tl-chip common max-w-[240px] truncate" title={f.name}>
              {f.name} · {formatBytes(f.size)}
            </span>
          ))}
          {dl.files.length > 4 && <span className="tl-term text-[13px] text-[var(--muted-2)] self-center">ещё {dl.files.length - 4}</span>}
        </div>
      )}

      {dl.searchingLong && (
        <p className="mt-3 tl-term text-[14px] text-[#ffb020] flex items-start gap-1.5">
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          Раздающие пока не найдены. Возможно, раздача неактивна или сеть блокирует торренты. Загрузка начнётся сама, как только появятся источники; можно также выбрать другой источник игры.
        </p>
      )}

      {dl.error && (
        <p className="mt-3 tl-term text-[14px] text-[#ff5b8a] flex items-start gap-1.5">
          <AlertTriangle size={13} className="shrink-0 mt-0.5" /> {dl.error}
        </p>
      )}

      {/* установка после загрузки */}
      {installing && (
        <div className="mt-3 pt-3 border-t border-[var(--line)]">
          <div className="flex items-center gap-2 tl-term text-[14px] text-[var(--cyan,#22d3ee)]">
            <Loader2 size={13} className="animate-spin" />
            {installState!.queued
              ? 'В очереди: ждёт окончания другой установки'
              : installState!.phase === 'scan'
              ? 'Проверка Защитником Windows…'
              : installState!.phase === 'installer'
              ? 'Установщик запущен — завершите установку и укажите exe на странице игры'
              : installState!.silent
                ? `Установка без мастера…${installState!.bytes ? ` ${formatBytes(installState!.bytes)}${eta.expectedBytes ? ` из ~${formatBytes(eta.expectedBytes)}` : ''}` : ''}`
                : 'Установка…'}
            {showBar && (
              <span className="ml-auto tl-head text-[10px] text-white">{installState!.silent ? '~' : ''}{eta.percent}%</span>
            )}
          </div>
          {installState!.phase === 'scan' && !installState!.queued && (
            <ScanStatus id={dl.id} startedAt={installState!.scanStartedAt} />
          )}
          {installState!.phase === 'install' && !installState!.queued && (
            <p className="mt-1 tl-term text-[14px] text-white/80">
              {eta.seconds !== null
                ? <>Осталось {formatEtaApprox(eta.seconds)}{installState!.silent ? ' (примерно: установщик не сообщает точный прогресс)' : ''}</>
                : eta.percent !== null && eta.percent >= 99
                  ? 'Почти готово — установщик завершает работу'
                  : 'Оцениваем время установки…'}
            </p>
          )}
          {installState!.silent && (
            <p className="mt-1.5 tl-term text-[14px] text-[var(--muted)]">
              Установщик может открыть свои окна: проверку файлов, DirectX, Visual C++. Завершите их — после этого появится кнопка «Играть».
              Распаковка репака может занимать несколько гигабайт памяти — на это время лучше закрыть браузер и игры.
            </p>
          )}
          {showBar && (
            <div className="mt-2 h-1.5 bg-white/5 border border-[var(--line)] overflow-hidden">
              <div className={`h-full transition-all duration-300 ${installState!.silent ? 'bg-[var(--cyan,#22d3ee)]/70' : 'bg-[var(--cyan,#22d3ee)]'}`} style={{ width: `${eta.percent}%` }} />
            </div>
          )}
        </div>
      )}
      {installDone && (
        <p className="mt-3 pt-3 border-t border-[var(--line)] tl-term text-[14px] text-[var(--green2)] flex items-center gap-1.5">
          <CheckCircle2 size={13} /> Игра установлена
        </p>
      )}
      {isInstalled && (
        <p className="mt-1.5 tl-term text-[14px] text-[var(--muted)]">
          {installedGame!.exePath
            ? 'Скачанные файлы лаунчер сохранил: в раздаче есть бонусы, дополнения или другой вариант кряка. Если они не нужны, удалите загрузку — установленная игра останется.'
            : 'Файл запуска не найден — укажите exe на странице игры. Скачанные файлы сохранены для переустановки.'}
        </p>
      )}
      {installError && !isInstalled && (
        <p className="mt-3 tl-term text-[14px] text-[#ff5b8a] flex items-start gap-1.5">
          <AlertTriangle size={13} className="shrink-0 mt-0.5" /> {installError}
        </p>
      )}
    </div>
  );
};

export default DownloadCard;
