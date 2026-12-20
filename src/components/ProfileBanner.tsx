import { useRef, useState } from 'react';
import { IconMaximize, IconX } from '@tabler/icons-react';

import type { BannerView } from '../utils/bannerView';
type Props = { src: string; view?: BannerView; expandable?: boolean; header?: boolean };

// Manual fades follow the visible intersection of the image and the frame.
function edgeMask({ zoom, x, y, edgeWidth, edgeSoftness }: BannerView) {
  const margin = (100 - zoom) / 2;
  const masks: string[] = [];
  function fade(direction: string, gap: number) {
    if (edgeWidth === 0 || (edgeWidth == null && gap <= 0)) return;
    const start = Math.max(0, -gap * 100 / zoom);
    const width = edgeWidth == null
      ? Math.min(20, 1400 / zoom, 200 * gap / zoom)
      : edgeWidth * Math.min(1, 100 / zoom);
    const mid = start + width / 2;
    const radius = width * edgeSoftness / 200;
    masks.push(`linear-gradient(to ${direction}, transparent ${mid - radius}%, rgba(0,0,0,.15) ${mid - radius / 2}%, rgba(0,0,0,.85) ${mid + radius / 2}%, black ${mid + radius}%)`);
  }
  fade('right', margin + x);
  fade('left', margin - x);
  fade('bottom', margin + y);
  fade('top', margin - y);
  return masks.length ? masks.join(', ') : undefined;
}

function shadeBackground({ shadeFrom, shadeSize }: BannerView) {
  if (shadeFrom === 'center') {
    if (shadeSize === 100) return 'black';
    const edge = (100 - shadeSize) / 2;
    const fade = Math.min(8, shadeSize / 3);
    return `linear-gradient(transparent ${edge}%, black ${edge + fade}%, black ${100 - edge - fade}%, transparent ${100 - edge}%)`;
  }
  const toward = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[shadeFrom];
  return `linear-gradient(to ${toward}, black, transparent ${shadeSize}%)`;
}

export default function ProfileBanner({ src, view, expandable = false, header = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState('');
  const [open, setOpen] = useState(false);
  return (
    <div className="group/cover absolute inset-0 isolate overflow-hidden bg-[#100c19]" style={{ containerType: 'size' }}>
      {failed !== src ? <>
        <img key={src} src={src} alt={expandable ? 'Баннер профиля' : ''} draggable={false}
          style={header && view ? {
            transform: `translate(${view.x}%, ${view.y}%) scale(${view.zoom / 100})`,
            maskImage: edgeMask(view),
            maskComposite: 'intersect',
          } : undefined}
          onError={() => setFailed(src)}
          className={header ? 'absolute inset-x-0 top-0 h-full w-full object-cover' : 'absolute inset-0 h-full w-full object-contain'} />
        {header && view && view.shade > 0 && (
          <div aria-hidden className="pointer-events-none absolute inset-0"
            style={{ background: shadeBackground(view), opacity: view.shade / 100 }} />
        )}
        {expandable && <>
          <button type="button" aria-label="Открыть баннер целиком"
            className="absolute inset-0 flex cursor-zoom-in items-start justify-end p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
            onClick={() => { setOpen(true); dialog.current?.showModal(); }}>
            <span className="rounded-full border border-white/20 bg-black/60 p-2 text-white opacity-0 transition-opacity group-hover/cover:opacity-100 group-focus-within/cover:opacity-100">
              <IconMaximize size={18} />
            </span>
          </button>
          <dialog ref={dialog} aria-label="Баннер профиля" onClose={() => setOpen(false)}
            onClick={() => dialog.current?.close()}
            className="fixed inset-0 m-auto max-h-none max-w-none cursor-zoom-out bg-transparent backdrop:bg-black/90">
            {open && <img src={src} alt="Баннер профиля" className="h-[90vh] w-[94vw] object-contain" />}
            <button type="button" aria-label="Закрыть" className="absolute right-2 top-2 rounded-full bg-black/70 p-2 text-white"><IconX /></button>
          </dialog>
        </>}
      </> : <div className="absolute inset-0 bg-gradient-to-br from-purple-950 via-[#171121] to-black" />}
    </div>
  );
}
