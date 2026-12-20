import { useEffect, useState } from 'react';
import { Loader2, Pause, Play, Wrench } from 'lucide-react';
import type { Download, InstallProgress } from '../market/types';
import { formatSpeed } from '../market/constants';
import { useInstallFlow } from '../../context/InstallFlowContext';
import { useBp } from './context';
import { Empty, Spinner } from './ui';

const STATUS: Record<string, string> = {
  downloading: 'Загружается', paused: 'Пауза', completed: 'Загружено', error: 'Ошибка', queued: 'В очереди',
};

export default function DownloadsScreen() {
  const bp = useBp();
  const flow = useInstallFlow();
  const electron = (window as any).electron;
  const [list, setList] = useState<Download[] | null>(null);
  const [installs, setInstalls] = useState<Record<string, InstallProgress>>({});

  useEffect(() => {
    if (!electron?.torrentList) { setList([]); return; }
    electron.torrentList().then((l: Download[]) => setList(l || [])).catch(() => setList([]));
    const offDl = electron.onTorrentUpdate?.((l: Download[]) => setList(l || []));
    electron.getInstallStatus?.().then((l: InstallProgress[]) => {
      if (Array.isArray(l)) setInstalls(Object.fromEntries(l.map((p) => [p.gameId, p])));
    }).catch(() => {});
    const offIn = electron.onInstallProgress?.((p: InstallProgress) => setInstalls((prev) => {
      const next = { ...prev };
      if (p.phase === 'idle' || p.phase === 'done') delete next[p.gameId];
      else next[p.gameId] = { ...prev[p.gameId], ...p };
      return next;
    }));
    return () => {
      if (typeof offDl === 'function') offDl();
      if (typeof offIn === 'function') offIn();
    };
  }, [electron]);

  if (!electron?.torrentList) return <Empty>Загрузки доступны в приложении Lustre для Windows</Empty>;
  if (list === null) return <Spinner label="Загружаем список…" />;

  // сначала идущие, потом на паузе, потом готовые к установке
  const order = (d: Download) => (d.status === 'downloading' ? 0 : d.status === 'paused' ? 1 : d.status === 'error' ? 2 : 3);
  const rows = [...list].sort((a, b) => order(a) - order(b) || (b.addedAt || 0) - (a.addedAt || 0));
  if (rows.length === 0) return <Empty>Загрузок нет — скачать игру можно со страницы игры в «Каталоге»</Empty>;

  return (
    <div className="bp-screen">
      <div className="bp-list">
        {rows.map((d, i) => {
          const inst = installs[d.id];
          const pending = flow?.pending.has(d.id);
          const pct = inst ? Math.max(0, inst.percent || 0) : Math.round((d.progress || 0) * 100);
          const label = inst ? (inst.queued ? 'В очереди на установку' : `Установка ${pct}%`)
            : pending ? 'Установка…'
            : `${STATUS[d.status] || d.status} · ${pct}%${d.status === 'downloading' && d.downloadSpeed ? ` · ${formatSpeed(d.downloadSpeed)}` : ''}`;
          const act = () => {
            if (inst || pending) return;
            if (d.status === 'downloading') electron.torrentPause?.(d.id);
            else if (d.status === 'paused' || d.status === 'error') electron.torrentResume?.(d.id);
            else if (d.status === 'completed') void flow?.install(d.id, d.gameTitle || 'Игра');
          };
          const Icon = inst || pending ? Loader2 : d.status === 'downloading' ? Pause : d.status === 'completed' ? Wrench : Play;
          const verb = inst || pending ? '' : d.status === 'downloading' ? 'Пауза' : d.status === 'completed' ? 'Установить' : 'Продолжить';
          return (
            <div key={d.id} className="bp-dl">
              <button type="button" className="bp-dl-main" data-bp-autofocus={i === 0 || undefined} onClick={act} disabled={!!inst || pending}>
                <Icon className={inst || pending ? 'animate-spin' : d.status === 'downloading' ? '' : 'fill-current'} />
                <div className="grow">
                  <div className="bp-dl-title">{d.gameTitle || 'Загрузка'}</div>
                  <div className="bp-dl-sub">{label}{d.error ? ` — ${d.error}` : ''}</div>
                  <div className="bp-progress"><i style={{ width: `${pct}%` }} /></div>
                </div>
                {verb ? <span className="bp-dl-verb">{verb}</span> : null}
              </button>
              {d.gameId ? (
                <button type="button" className="bp-btn ghost" onClick={() => bp.openGame(Number(d.gameId))}>Об игре</button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
