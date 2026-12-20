import SettingsRange from './SettingsRange';
import ProfileBanner from './ProfileBanner';
import { shadeDirections, type BannerView } from '../utils/bannerView';

type Props = { view: BannerView; change: (view: BannerView) => void };

export function BannerLayout({ view, change }: Props) {
  return <div role="group" aria-label="Размещение баннера" className="grid grid-cols-2 gap-2">
    {(['header', 'page'] as const).map(layout => (
      <button key={layout} type="button" aria-pressed={view.layout === layout}
        className={view.layout === layout ? 'tl-btn solid' : 'tl-btn ghost'}
        onClick={() => change({ ...view, layout })}>
        {layout === 'header' ? 'Шапка' : 'Фон страницы'}
      </button>
    ))}
  </div>;
}

export function columnStyle(view: BannerView) {
  return {
    '--block-alpha': (100 - view.blockTransparency) + '%',
    width: view.columnWidth + '%',
    backgroundColor: 'rgb(16 12 25 / ' + (100 - view.transparency) + '%)',
  };
}

export function BannerEffects({ view, change }: Props) {
  const range = (key: 'columnWidth' | 'transparency' | 'blockTransparency' | 'shade' | 'shadeSize' | 'edgeSoftness', label: string, min = 0) => (
    <label className="flex flex-wrap items-center justify-between gap-2 text-sm text-white">
      {label}<span className="tabular-nums text-accent">{view[key]}%</span>
      <SettingsRange aria-label={label} min={min} max={100} value={view[key]} className="w-full"
        onChange={e => change({ ...view, [key]: e.target.valueAsNumber })} />
    </label>
  );
  return <div className="space-y-3">
    {view.layout === 'page' && <>
      {range('columnWidth', 'Ширина колонки', 50)}
      {range('transparency', 'Прозрачность фона колонки')}
      {range('blockTransparency', 'Прозрачность блоков профиля')}
    </>}
    <div className="space-y-3 border-t border-[var(--line)] pt-3">
      <div className="flex items-center justify-between gap-2 text-sm text-white">
        <span>Ширина перехода по краям</span>
        <span className="ml-auto tabular-nums text-accent">{view.edgeWidth == null ? 'Авто' : view.edgeWidth + '%'}</span>
        <button type="button" className="tl-btn ghost"
          onClick={() => change({ ...view, edgeWidth: view.edgeWidth == null ? 14 : null })}>
          {view.edgeWidth == null ? 'Вручную' : 'Авто'}
        </button>
      </div>
      <SettingsRange aria-label="Ширина перехода по краям" min={0} max={50} value={view.edgeWidth ?? 14}
        className="w-full" onChange={e => change({ ...view, edgeWidth: e.target.valueAsNumber })} />
      {view.edgeWidth !== 0 && range('edgeSoftness', 'Плавность перехода')}
      {view.edgeWidth == null && <p className="tl-term tl-muted text-[15px]">Авто сглаживает только открытые края. Выберите «Вручную», чтобы настроить все четыре стороны.</p>}
    </div>
    <div className="space-y-3 border-t border-[var(--line)] pt-3">
      {range('shade', 'Затемнение баннера')}
      {view.shade > 0 && <>
        <label className="flex items-center justify-between gap-2 text-sm text-white">
          Расположение
          <select className="tl-select" value={view.shadeFrom}
            onChange={e => change({ ...view, shadeFrom: e.target.value as BannerView['shadeFrom'] })}>
            {Object.entries(shadeDirections).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        {range('shadeSize', view.shadeFrom === 'left' || view.shadeFrom === 'right' ? 'Ширина затемнения' : 'Высота затемнения', 1)}
      </>}
    </div>
  </div>;
}

export function BannerSample({ src, view, name, avatar }: {
  src: string; view: BannerView; name?: string; avatar?: string;
}) {
  const blockStyle = { backgroundColor: 'rgb(15 10 23 / ' + (100 - view.blockTransparency) + '%)' };
  const page = view.layout === 'page';
  return <div className="relative w-full overflow-hidden" style={{ aspectRatio: page ? 16 / 9 : 100 / (view.height || 30) }}>
    <ProfileBanner src={src} header view={view} />
    {(page || name) && <div style={page ? columnStyle(view) : undefined} className={page
      ? 'relative mx-auto h-full border-x border-white/10 p-[3%]'
      : 'absolute inset-x-0 bottom-0 p-[3%]'}>
      <div className="flex items-center gap-2">
        {avatar ? <img src={avatar} alt="" draggable={false} className="w-[16%] aspect-square object-cover" />
          : <div className="w-[16%] aspect-square rounded-full border-2 border-[var(--pink)] bg-black/50" />}
        <div className="truncate text-sm font-bold text-white [text-shadow:0_1px_4px_black]">{name || 'Профиль'}</div>
      </div>
      {page && <div aria-hidden className="mt-[6%] grid h-[65%] grid-cols-3 gap-2">
        <div className="col-span-2 grid gap-2">
          {[0, 1].map(i => <div key={i} style={blockStyle} className="border border-white/10">
            <div className="h-1/4 bg-[var(--pink)]/20" />
            <div className="m-[6%] h-1 w-2/3 bg-white/25" />
          </div>)}
        </div>
        <div style={blockStyle} className="border border-white/10 p-2">
          <div className="h-1 w-2/3 bg-[var(--cyan2)]" />
          {[0, 1, 2].map(i => <div key={i} className="mt-3 h-1 bg-white/20" />)}
        </div>
      </div>}
    </div>}
  </div>;
}
