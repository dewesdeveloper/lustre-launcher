import { startPolling } from '../../utils/poll';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Play } from 'lucide-react';
import { isPlayableVideo } from '../../components/GameVideo';
import VideoPlayer from '../../components/VideoPlayer';
import { mediaPreview, toEmbedUrl } from '../market/components/details/MediaGallery';
import type { GameMedia } from '../market/types';
import { useBp, useBpHandler } from './context';
import { focusEl, focusFirst } from './focus';
import { BpImg, Glyph } from './ui';
import { bpSound } from './sounds';

const THUMBS = 4;
const AUTO_MS = 6000;

/**
 * Скриншоты и видео игры: большой слайд, под ним 4 превью. Стрелки на слайде или на превью
 * листают, A — во весь экран (видео — в плеере лаунчера). Слайды сменяются сами, пока игрок
 * здесь ничего не трогает. Видео в слайде — обложкой: трейлеры тяжёлые, крутить их фоном незачем.
 */
export default function MediaSlider({ media, active }: { media: GameMedia[]; active: boolean }) {
  const bp = useBp();
  const items = media.filter((m) => m?.url);
  const [idx, setIdx] = useState(0);
  const [viewer, setViewer] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const keepThumbFocus = useRef(false);
  const n = items.length;

  // фокус был на превью — после сдвига полосы он остаётся на превью текущего слайда
  useEffect(() => {
    if (!keepThumbFocus.current) return;
    keepThumbFocus.current = false;
    focusEl(thumbsRef.current?.querySelector<HTMLElement>(`[data-media="${idx}"]`));
  }, [idx]);

  // открылся просмотр — фокус внутрь (кнопка плеера у видео, точка закрытия у картинки)
  const viewerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!viewer) return;
    const r = requestAnimationFrame(() => { if (viewerRef.current) focusFirst(viewerRef.current); });
    return () => cancelAnimationFrame(r);
  }, [viewer, idx]);

  // автопрокрутка: только пока фокус не в медиа, окно видно и просмотр закрыт
  useEffect(() => {
    if (n < 2 || viewer || !active) return;
    return startPolling(() => {
      if (document.visibilityState !== 'visible') return;
      if (boxRef.current?.contains(document.activeElement)) return;
      setIdx((i) => (i + 1) % n);
    }, AUTO_MS);
  }, [n, viewer, active]);

  const closeViewer = () => {
    setViewer(false);
    bpSound('back');
    requestAnimationFrame(() => focusEl(boxRef.current?.querySelector<HTMLElement>('.bp-media-main')));
  };

  useBpHandler((a) => {
    if (viewer) {
      if (a === 'left' || a === 'right') {
        if (n > 1) { setIdx((i) => (i + (a === 'left' ? -1 : 1) + n) % n); bpSound('move'); }
        return true;
      }
      if (a === 'back') { closeViewer(); return true; }
      // у картинки A закрывает просмотр; у видео — нажимает кнопку плеера в фокусе
      if (a === 'accept' && !items[idx]?.is_video) { closeViewer(); return true; }
      return false;
    }
    const el = document.activeElement as HTMLElement | null;
    if (!el || !boxRef.current?.contains(el)) return false;
    // со слайда вниз — на превью именно этого кадра
    if (a === 'down' && el.classList.contains('bp-media-main') && n > 1) {
      if (focusEl(thumbsRef.current?.querySelector<HTMLElement>(`[data-media="${idx}"]`))) { bpSound('move'); return true; }
      return false;
    }
    if (a !== 'left' && a !== 'right') return false;
    const by = a === 'left' ? -1 : 1;
    if (el.classList.contains('bp-media-thumb')) {
      // по превью — без перескока с последнего на первое: на краю упираемся
      const next = idx + by;
      if (next < 0 || next >= n) { bpSound('bump'); return true; }
      keepThumbFocus.current = true;
      setIdx(next);
      bpSound('move');
      return true;
    }
    // на большом слайде — по кругу
    if (n > 1) { setIdx((i) => (i + by + n) % n); bpSound('move'); }
    return true;
  }, active);

  if (n === 0) return null;
  const cur = items[Math.min(idx, n - 1)];
  const start = Math.max(0, Math.min(idx - 1, n - THUMBS));
  const strip = items.slice(start, start + THUMBS).map((m, i) => ({ m, i: start + i }));

  return (
    <section className="bp-media" ref={boxRef}>
      <button type="button" className="bp-media-main" onClick={() => setViewer(true)} aria-label="Открыть во весь экран">
        <div key={cur.id ?? idx} className="bp-media-slide">
          <BpImg src={mediaPreview(cur)} alt="" />
        </div>
        {cur.is_video ? <span className="bp-media-play"><Play className="fill-current" /></span> : null}
        {n > 1 ? (
          <>
            <span className="bp-media-arrow l"><ChevronLeft /></span>
            <span className="bp-media-arrow r"><ChevronRight /></span>
            <span className="bp-media-count">{idx + 1} / {n}</span>
          </>
        ) : null}
        <span className="bp-media-zoom"><Glyph k="accept" pad={bp.pad} /> <Maximize2 size={16} /></span>
      </button>

      {n > 1 ? (
        <div className="bp-media-thumbs" ref={thumbsRef}>
          {strip.map(({ m, i }) => (
            <button
              key={i}
              type="button"
              data-media={i}
              className={`bp-media-thumb ${i === idx ? 'on' : ''}`}
              onFocus={() => setIdx(i)}
              onClick={() => { setIdx(i); setViewer(true); }}
              aria-label={m.is_video ? `Видео ${i + 1}` : `Изображение ${i + 1}`}
            >
              <BpImg key={m.url} src={mediaPreview(m)} alt="" />
              {m.is_video ? <span className="bp-media-play sm"><Play className="fill-current" /></span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {viewer ? (
        <div ref={viewerRef} className="bp-layer bp-viewer" data-bp-scope onClick={(e) => { if (e.target === e.currentTarget) closeViewer(); }}>
          {cur.is_video ? (
            isPlayableVideo(cur.url)
              ? <div className="bp-viewer-video"><VideoPlayer key={cur.url} src={cur.url} poster={mediaPreview(cur) || undefined} className="absolute inset-0" /></div>
              : <iframe key={cur.url} src={toEmbedUrl(cur.url)} title="Видео игры" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          ) : <img key={cur.url} src={cur.url} alt="" draggable={false} onClick={closeViewer} />}
          <div className="bp-viewer-bar">
            <span><Glyph k="back" pad={bp.pad} /> Закрыть</span>
            {cur.is_video ? <span><Glyph k="accept" pad={bp.pad} /> Воспроизвести</span> : null}
            {n > 1 ? <span>◀ ▶ Листать · {idx + 1} / {n}</span> : null}
          </div>
          {/* у картинки нет кнопок — фокусная точка слоя, чтобы A/B доходили сюда, а не до страницы под ним */}
          {!cur.is_video ? <button type="button" className="bp-viewer-focus" data-bp-autofocus aria-label="Закрыть" onClick={closeViewer} /> : null}
        </div>
      ) : null}
    </section>
  );
}
