import { startPolling } from '../../utils/poll';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, MicOff, Headphones, HeadphoneOff, PhoneOff, Video, MonitorUp, Loader2, GripVertical } from 'lucide-react';
import {
  leaveVoiceChannel, toggleVoiceMute, toggleVoiceDeaf, toggleVoiceVideo, setVoiceScreenShare, clearVoiceNotice,
} from '../../api/voiceChannel';
import { ConnectionBars } from '../callStage';
import ScreenSourcePicker, { type DesktopSource } from '../ScreenSourcePicker';
import { useVoice } from './useVoice';
import './voice.css';

function fmt(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}


/* ── Положение и масштаб плашки: перетаскивание за шапку, масштаб за уголок ── */
const BOX_KEY = 'lh.voiceBar.box.v1';
const MARGIN = 6;
export const VOICE_BAR_SCALE_MIN = 0.75;
export const VOICE_BAR_SCALE_MAX = 1.6;
type Box = { left: number; bottom: number; scale: number };
const DEFAULT_BOX: Box = { left: 12, bottom: 12, scale: 1 };

function loadBox(): Box {
  try {
    const b = JSON.parse(localStorage.getItem(BOX_KEY) || 'null');
    if (b && [b.left, b.bottom, b.scale].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      return { left: b.left, bottom: b.bottom, scale: clampScale(b.scale) };
    }
  } catch { /* битое значение — по умолчанию */ }
  return DEFAULT_BOX;
}
function clampScale(s: number) { return Math.min(VOICE_BAR_SCALE_MAX, Math.max(VOICE_BAR_SCALE_MIN, s)); }

/** Удерживает плашку в границах контейнера (окна лаунчера под шапкой). */
function clampBox(b: Box, el: HTMLElement | null): Box {
  const parent = el?.offsetParent as HTMLElement | null;
  if (!el || !parent) return b;
  const w = el.offsetWidth, h = el.offsetHeight;
  const pw = parent.clientWidth, ph = parent.clientHeight;
  const left = Math.round(Math.min(Math.max(MARGIN, b.left), Math.max(MARGIN, pw - w - MARGIN)));
  const bottom = Math.round(Math.min(Math.max(MARGIN, b.bottom), Math.max(MARGIN, ph - h - MARGIN)));
  return { left, bottom, scale: b.scale };
}

function useFloatingBox(active: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  // saved — что выбрал пользователь (хранится); shown — то же, но прижатое к границам окна
  const [saved, setSaved] = useState<Box>(loadBox);
  const [shown, setShown] = useState<Box>(saved);
  const dragging = useRef(false); // пока тянем — не пересчитываем из сохранённого

  const reclamp = useCallback(() => {
    if (dragging.current) return;
    setShown((prev) => {
      const next = clampBox(saved, ref.current);
      return prev.left === next.left && prev.bottom === next.bottom && prev.scale === next.scale ? prev : next;
    });
  }, [saved]);

  useLayoutEffect(() => { if (active) reclamp(); }, [active, reclamp]);
  useEffect(() => {
    if (!active) return;
    const parent = ref.current?.offsetParent as HTMLElement | null;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => reclamp()) : null;
    if (parent) ro?.observe(parent);
    if (ref.current) ro?.observe(ref.current);
    window.addEventListener('resize', reclamp);
    return () => { ro?.disconnect(); window.removeEventListener('resize', reclamp); };
  }, [active, reclamp]);

  const commit = (b: Box) => {
    dragging.current = false;
    const c = clampBox(b, ref.current);
    setSaved(c); setShown(c);
    try { localStorage.setItem(BOX_KEY, JSON.stringify(c)); } catch { /* квота */ }
  };

  /** Перетаскивание: тянем за шапку (кроме кнопок). */
  const onDragStart = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const el = ref.current; if (!el) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, start = shown;
    let last = start;
    const move = (ev: PointerEvent) => {
      last = clampBox({ ...start, left: start.left + ev.clientX - sx, bottom: start.bottom - (ev.clientY - sy) }, el);
      setShown(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      document.body.style.userSelect = '';
      commit(last);
    };
    document.body.style.userSelect = 'none';
    dragging.current = true;
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  /** Масштаб: тянем правый верхний уголок (плашка привязана к левому нижнему углу). */
  const onResizeStart = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const el = ref.current; if (!el) return;
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, start = shown;
    const w0 = el.offsetWidth, h0 = el.offsetHeight;
    let last = start;
    const move = (ev: PointerEvent) => {
      // по диагонали: берём большее из относительных изменений ширины и высоты
      const k = Math.max((w0 + ev.clientX - sx) / w0, (h0 - (ev.clientY - sy)) / h0);
      last = { ...start, scale: Math.round(clampScale(start.scale * k) * 100) / 100 };
      setShown(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      document.body.style.userSelect = '';
      // после смены размера плашка могла вылезти за край — прижимаем на следующем кадре
      requestAnimationFrame(() => commit(last));
    };
    document.body.style.userSelect = 'none';
    dragging.current = true;
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const reset = () => commit(DEFAULT_BOX);

  return { ref, box: shown, onDragStart, onResizeStart, reset };
}

/**
 * Плашка «Голосовая связь подключена» (как внизу слева в Discord): видна на любой
 * странице лаунчера, пока вы в голосовом канале. Клик по названию — к каналу.
 * Шапку можно тянуть мышью, уголок справа сверху меняет масштаб (двойной клик —
 * вернуть как было); положение и масштаб запоминаются.
 */
export default function VoiceConnectedBar() {
  const v = useVoice();
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now());
  const [picker, setPicker] = useState(false);
  const fb = useFloatingBox(v.status !== 'idle');

  useEffect(() => {
    if (v.status === 'idle') return;
    return startPolling(() => setNow(Date.now()), 1000, { focusDuringGame: true });
  }, [v.status]);

  // уведомление без активного канала (кик, ошибка входа) — отдельный тост
  if (v.status === 'idle') {
    if (!v.notice) return null;
    return (
      <div className="absolute left-3 bottom-3 z-[60] vc-pop max-w-[300px] px-4 py-2.5 bg-[#0d0a14] border border-[var(--line-2)] shadow-[var(--glow)] flex items-center gap-3">
        <span className="tl-term text-[15px] text-pearl">{v.notice}</span>
        <button onClick={clearVoiceNotice} className="text-pearl/70 hover:text-white tl-term text-[15px]">✕</button>
      </div>
    );
  }

  const connected = v.status === 'connected';
  const share = () => {
    if (v.sharing) { void setVoiceScreenShare(false); return; }
    if ((window as any).electron?.getDesktopSources) setPicker(true);
    else void setVoiceScreenShare(true);
  };
  const btn = (active: boolean, danger?: boolean) =>
    `w-8 h-8 flex items-center justify-center border transition-colors ${
      danger ? 'text-red-300 border-red-500/40 bg-red-500/10 hover:bg-red-500/20'
        : active ? 'text-black bg-accent border-accent' : 'text-pearl/70 border-[var(--line)] hover:text-white hover:border-[var(--line-2)]'
    }`;

  return (
    // внешний блок — позиция в пикселях окна, внутренний — масштаб (CSS zoom меняет и раскладку,
    // поэтому размер внешнего блока всегда равен видимому размеру плашки)
    <div ref={fb.ref} style={{ left: fb.box.left, bottom: fb.box.bottom }} className="absolute z-[60] vc-pop group/vb">
    <div
      style={{ zoom: fb.box.scale }}
      className="w-[290px] bg-[#0d0a14]/95 backdrop-blur border border-[var(--line-2)] shadow-[0_10px_30px_rgba(0,0,0,.6),var(--glow-sm)]"
    >
      <div
        onPointerDown={fb.onDragStart}
        onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button')) fb.reset(); }}
        className="flex items-center gap-2 pl-1.5 pr-3 pt-2.5 cursor-grab active:cursor-grabbing select-none"
        title="Потяните, чтобы переместить"
      >
        <GripVertical size={12} className="text-pearl/30 group-hover/vb:text-pearl/60 shrink-0 -mr-1" />
        {connected
          ? <span className="w-2 h-2 bg-[var(--green2)] shadow-[0_0_6px_var(--green2)]" />
          : <Loader2 size={12} className="animate-spin text-amber-300" />}
        <span className={`tl-head text-[10px] uppercase tracking-[0.16em] ${connected ? 'text-[var(--green2)]' : 'text-amber-300'}`}>
          {v.status === 'connecting' ? 'Подключение…' : v.status === 'reconnecting' ? 'Переподключение…' : 'Голосовая связь'}
        </span>
        {connected && <ConnectionBars quality={v.quality} />}
        <span className="flex-1" />
        {connected && v.startedAt && <span className="tl-num text-[10px] text-pearl/72">{fmt(Math.max(0, Math.floor((now - v.startedAt) / 1000)))}</span>}
        <button onClick={() => void leaveVoiceChannel()} title="Отключиться" className="w-7 h-7 flex items-center justify-center text-pearl/60 hover:text-red-400"><PhoneOff size={15} /></button>
      </div>
      <button
        onClick={() => v.communityId && navigate(`/community/${v.communityId}`, { state: { tab: 'voice', channelId: v.channelId } })}
        className="block w-full text-left px-3 pb-2 group/n"
        title="Открыть канал"
      >
        <span className="block tl-term text-[16px] text-white truncate group-hover/n:text-accent">{v.channelName}</span>
        <span className="block tl-term text-[13px] tl-muted truncate">{v.communityName}</span>
      </button>
      <div className="flex items-center gap-1.5 px-3 pb-2.5">
        <button className={btn(false, v.selfMute || v.serverMute)} onClick={toggleVoiceMute} title={v.selfMute ? 'Включить микрофон' : 'Выключить микрофон'}>
          {v.selfMute || v.serverMute ? <MicOff size={15} /> : <Mic size={15} />}
        </button>
        <button className={btn(false, v.selfDeaf)} onClick={toggleVoiceDeaf} title={v.selfDeaf ? 'Включить звук' : 'Выключить звук'}>
          {v.selfDeaf ? <HeadphoneOff size={15} /> : <Headphones size={15} />}
        </button>
        <button className={btn(v.video)} onClick={() => void toggleVoiceVideo()} title="Камера" disabled={!connected}><Video size={15} /></button>
        <button className={btn(v.sharing)} onClick={share} title="Демонстрация экрана" disabled={!connected}><MonitorUp size={15} /></button>
        {v.notice && <span className="ml-1 tl-term text-[13px] text-amber-200/90 truncate" title={v.notice}>{v.notice}</span>}
      </div>
    </div>
      <div
        onPointerDown={fb.onResizeStart}
        onDoubleClick={fb.reset}
        title="Потяните, чтобы изменить размер (двойной клик — сбросить положение и размер)"
        className="absolute top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize border-t-2 border-r-2 border-transparent group-hover/vb:border-[var(--line-2)] hover:!border-accent"
      />
      {picker && (
        <ScreenSourcePicker open onClose={() => setPicker(false)} onPick={(s: DesktopSource) => { setPicker(false); void setVoiceScreenShare(true, s.id); }} />
      )}
    </div>
  );
}
