import SettingsRange from '../../../components/SettingsRange';
import { useRef } from 'react';
import { BannerLayout, BannerSample, BannerEffects } from '../../../components/BannerLayout';
import { centeredBanner, clampView, type BannerView } from '../../../utils/bannerView';

type Props = { src: string; view: BannerView; change: (view: BannerView) => void };

export default function BannerPosition({ src, view, change }: Props) {
  const page = view.layout === 'page';
  const drag = useRef<{ id: number; left: number; top: number; start: BannerView } | null>(null);
  const limit = Math.floor(Math.min(100, view.zoom / 2));
  const controls = [
    ['zoom', 'Масштаб', 50, 300],
    ['x', 'По горизонтали', -limit, limit],
    ['y', 'По вертикали', -limit, limit],
  ] as const;
  return <div className="mt-5 space-y-4 border-t border-[var(--line)] pt-4">
    <div className="flex items-center justify-between gap-2">
      <span className="tl-head text-[11px] text-white">ПОЛОЖЕНИЕ БАННЕРА</span>
      <button type="button" className="tl-btn ghost" onClick={() => change({ ...centeredBanner, layout: view.layout })}>Сбросить</button>
    </div>
    <BannerLayout view={view} change={change} />
    <div className="relative touch-none select-none cursor-grab active:cursor-grabbing overflow-hidden border border-[var(--line)]"
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, left: e.clientX, top: e.clientY, start: view };
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const { width, height } = e.currentTarget.getBoundingClientRect();
        change(clampView({ ...d.start, x: d.start.x + 100 * (e.clientX - d.left) / width,
          y: d.start.y + 100 * (e.clientY - d.top) / height }));
      }}>
      <BannerSample src={src} view={view} />
    </div>
    <BannerEffects view={view} change={change} />
    {!page && <div className="space-y-2 text-sm text-white">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="banner-height">Высота баннера</label>
        <span className="ml-auto tabular-nums text-accent">{view.height ? view.height + '% ширины' : 'Авто · 30%'}</span>
        {!!view.height && <button type="button" className="tl-btn ghost" onClick={() => change({ ...view, height: 0 })}>Авто</button>}
      </div>
      <SettingsRange id="banner-height" min={20} max={70}
        value={view.height || 30}
        className="w-full"
        onChange={e => change({ ...view, height: e.target.valueAsNumber })} />
    </div>}
    {controls.map(([key, label, min, max]) => (
      <label key={key} className="flex flex-wrap items-center justify-between gap-2 text-sm text-white">
        {label}<span className="tabular-nums text-accent">{view[key]}%</span>
        <SettingsRange aria-label={label} min={min} max={max} value={view[key]}
          className="w-full"
          onChange={e => change(clampView({ ...view, [key]: e.target.valueAsNumber }))} />
      </label>
    ))}
    <p className="tl-term text-[15px] tl-muted">Перетащите изображение или используйте ползунки. Нажмите «Сохранить», чтобы запомнить настройки баннера на этом устройстве.</p>
  </div>;
}
