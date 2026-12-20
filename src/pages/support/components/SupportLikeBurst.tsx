// Лайк от поддержки: на весь экран поднимается большой палец вверх с волной и искрами.
// Показывается автору тикета один раз на каждый лайк (см. likeNotSeen) и по клику на отметку в шапке.
import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { IconThumbUpFilled } from '@tabler/icons-react';

const DURATION_MS = 2600;
const SEEN_KEY = 'lh_support_like_seen'; // { [ticketId]: liked_at } — какие лайки пользователь уже видел

function readSeen(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

/** Лайк в тикете есть, а пользователь его ещё не видел */
export function likeNotSeen(ticketId: number, likedAt?: string | null): boolean {
  return !!likedAt && readSeen()[ticketId] !== likedAt;
}

export function markLikeSeen(ticketId: number, likedAt: string) {
  const seen = readSeen();
  seen[ticketId] = likedAt;
  // держим только последние записи
  const keys = Object.keys(seen);
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete seen[k];
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* ignore */ }
}

const CSS = `
.lk-root{position:fixed;inset:0;z-index:100000;pointer-events:none;display:flex;align-items:center;justify-content:center;flex-direction:column;
  background:radial-gradient(circle at 50% 50%,rgb(var(--accent-rgb)/.22),rgba(5,4,7,.55) 55%,rgba(5,4,7,.7));animation:lk-bg ${DURATION_MS}ms ease forwards}
.lk-thumb{position:relative;color:var(--accent);filter:drop-shadow(0 0 28px rgb(var(--accent-rgb)/.85)) drop-shadow(0 0 70px rgb(var(--violet-rgb)/.6));
  animation:lk-pop ${DURATION_MS}ms cubic-bezier(.2,1.4,.4,1) forwards;transform-origin:50% 80%}
.lk-ring{position:absolute;left:50%;top:50%;width:220px;height:220px;margin:-110px 0 0 -110px;border-radius:50%;border:3px solid rgb(var(--accent-rgb)/.8);
  animation:lk-ring 1.1s .18s ease-out forwards;opacity:0}
.lk-ring.r2{border-color:rgb(var(--violet-rgb)/.7);animation-delay:.38s}
.lk-spark{position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;background:var(--accent);box-shadow:0 0 12px var(--accent);
  opacity:0;animation:lk-spark 1s .22s cubic-bezier(.2,.8,.3,1) forwards}
.lk-text{margin-top:26px;font-family:var(--font-head,inherit);font-size:20px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#fff;
  text-shadow:0 0 18px rgb(var(--accent-rgb)/.8);opacity:0;animation:lk-text ${DURATION_MS}ms ease forwards}
@keyframes lk-bg{0%{opacity:0}12%{opacity:1}78%{opacity:1}100%{opacity:0}}
@keyframes lk-pop{0%{transform:translateY(60vh) scale(.3) rotate(-25deg);opacity:0}
  28%{transform:translateY(0) scale(1.15) rotate(8deg);opacity:1}
  40%{transform:scale(.95) rotate(-4deg)}52%{transform:scale(1.03) rotate(0)}
  78%{transform:scale(1);opacity:1}100%{transform:translateY(-12vh) scale(1.25);opacity:0}}
@keyframes lk-ring{0%{transform:scale(.4);opacity:.9}100%{transform:scale(3.2);opacity:0}}
@keyframes lk-spark{0%{transform:rotate(var(--a)) translateX(0) scale(1);opacity:1}100%{transform:rotate(var(--a)) translateX(var(--d)) scale(.2);opacity:0}}
@keyframes lk-text{0%,22%{opacity:0;transform:translateY(12px)}34%{opacity:1;transform:none}78%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.lk-thumb,.lk-text{animation:lk-bg ${DURATION_MS}ms ease forwards}.lk-ring,.lk-spark{display:none}}
`;

export function SupportLikeBurst({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, DURATION_MS);
    return () => clearTimeout(t);
  }, [onDone]);

  const sparks = useMemo(() => Array.from({ length: 14 }, (_, i) => ({
    a: `${(360 / 14) * i + Math.random() * 12}deg`,
    d: `${160 + Math.random() * 140}px`,
    bg: i % 2 ? 'var(--violet, #8338ec)' : undefined,
  })), []);

  return createPortal(
    <div className="lk-root" aria-live="polite" role="status">
      <style>{CSS}</style>
      <div className="relative">
        <span className="lk-ring" />
        <span className="lk-ring r2" />
        {sparks.map((s, i) => (
          <span key={i} className="lk-spark" style={{ ['--a' as any]: s.a, ['--d' as any]: s.d, background: s.bg, boxShadow: s.bg ? `0 0 12px ${s.bg}` : undefined }} />
        ))}
        <IconThumbUpFilled className="lk-thumb" size={220} />
      </div>
      <div className="lk-text">Поддержка ставит вам лайк</div>
    </div>,
    document.body,
  );
}
