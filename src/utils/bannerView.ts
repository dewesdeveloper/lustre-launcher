export const shadeDirections = {
  center: 'По центру', top: 'Сверху', bottom: 'Снизу', left: 'Слева', right: 'Справа',
} as const;

export type BannerView = {
  layout: 'header' | 'page';
  columnWidth: number;
  transparency: number;
  blockTransparency: number;
  edgeWidth: number | null;
  edgeSoftness: number;
  shade: number;
  shadeSize: number;
  shadeFrom: keyof typeof shadeDirections;
  height: number;
  zoom: number;
  x: number;
  y: number;
};

export const centeredBanner: BannerView = {
  layout: 'header', columnWidth: 68, transparency: 25, blockTransparency: 0,
  edgeWidth: null, edgeSoftness: 100,
  shade: 0, shadeSize: 100, shadeFrom: 'center',
  height: 0, zoom: 100, x: 0, y: 0,
};

function percent(value: number, fallback: number, min = 0) {
  return Number.isFinite(value) ? Math.min(100, Math.max(min, Math.round(value))) : fallback;
}

export function clampView(v: BannerView): BannerView {
  const zoom = Math.max(50, Math.min(300, Math.round(v.zoom)));
  const limit = Math.min(100, Math.floor(zoom / 2));
  const offset = (n: number) => Math.round(Math.max(-limit, Math.min(limit, n)));
  // Zero selects the automatic 30% height.
  const height = Number.isFinite(v.height) && v.height > 0 ? Math.max(20, Math.min(70, Math.round(v.height))) : 0;
  return {
    columnWidth: percent(v.columnWidth, centeredBanner.columnWidth, 50),
    transparency: percent(v.transparency, centeredBanner.transparency),
    blockTransparency: percent(v.blockTransparency, 0),
    edgeWidth: typeof v.edgeWidth === "number" && Number.isFinite(v.edgeWidth) ? Math.min(50, percent(v.edgeWidth, 14)) : null,
    edgeSoftness: percent(v.edgeSoftness, 100),
    shade: percent(v.shade, 0),
    shadeSize: percent(v.shadeSize, 100, 1),
    shadeFrom: Object.prototype.hasOwnProperty.call(shadeDirections, v.shadeFrom) ? v.shadeFrom : 'center',
    layout: v.layout === 'page' ? 'page' : 'header', height, zoom, x: offset(v.x), y: offset(v.y),
  };
}

export function bannerKey(id: number, src: string) {
  // Avoid storing long data URIs or signed URLs as preference keys.
  let hash = 2166136261;
  for (let i = 0; i < src.length; i++) hash = Math.imul(hash ^ src.charCodeAt(i), 16777619);
  return `lustre.banner.v1.${id}.${src.length}.${hash >>> 0}`;
}

export function readBannerView(key: string): BannerView {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    if (v && [v.zoom, v.x, v.y].every(Number.isFinite)) return clampView(v);
  } catch { /* Local preferences may be unavailable. */ }
  return centeredBanner;
}
