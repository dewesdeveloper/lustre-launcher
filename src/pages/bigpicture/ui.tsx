import { useState, type ReactNode } from 'react';
import { gameKeyArtUrl } from '../../utils/gameBanner';

/** Картинка с запасным вариантом (крупная обложка Steam есть не у всех игр) */
export function BpImg({ src, fallback, alt = '', className }: { src: string; fallback?: string; alt?: string; className?: string }) {
  const [cur, setCur] = useState(src || fallback || '');
  if (!cur) return <div className={`bp-noimg ${className || ''}`}>LUSTRE</div>;
  return (
    <img
      src={cur}
      alt={alt}
      loading="lazy"
      draggable={false}
      className={className}
      onError={() => { if (fallback && cur !== fallback) setCur(fallback); else setCur(''); }}
    />
  );
}

export type TileGame = { ID?: number; title?: string; header_image?: string; banner_url?: string };

export function GameTile({ game, badge, sub, onClick, focusKey, autoFocus }: {
  game: TileGame; badge?: ReactNode; sub?: ReactNode; onClick: () => void; focusKey?: string; autoFocus?: boolean;
}) {
  return (
    <button
      type="button"
      className="bp-tile"
      onClick={onClick}
      data-bp-key={focusKey}
      data-bp-autofocus={autoFocus || undefined}
    >
      <div className="bp-tile-art">
        <BpImg src={gameKeyArtUrl(game)} fallback={game.header_image || game.banner_url} alt={game.title} />
        {badge ? <span className="bp-tile-badge">{badge}</span> : null}
      </div>
      <div className="bp-tile-cap">
        <span className="bp-tile-title">{game.title || 'Без названия'}</span>
        {sub ? <span className="bp-tile-sub">{sub}</span> : null}
      </div>
    </button>
  );
}

/** Обозначение кнопки: на геймпаде — A/B/X/Y, на клавиатуре — клавиша */
const PAD: Record<string, string> = { accept: 'A', back: 'B', secondary: 'X', search: 'Y', menu: '☰', tabs: 'LB RB' };
const KEYS: Record<string, string> = { accept: 'Enter', back: 'Esc', secondary: 'F2', search: 'F3', menu: 'F10', tabs: 'Tab' };

export function Glyph({ k, pad }: { k: keyof typeof PAD; pad: boolean }) {
  const label = pad ? PAD[k] : KEYS[k];
  return <span className={`bp-glyph ${pad ? `pad pad-${k}` : 'key'}`}>{label}</span>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="bp-empty">
      <div className="bp-spin" />
      {label ? <p>{label}</p> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="bp-empty"><p>{children}</p></div>;
}
