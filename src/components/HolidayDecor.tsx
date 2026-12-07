import type { CSSProperties } from 'react';
import { useHolidayActive } from '../utils/holiday';
import santaHat from '../assets/holiday/santa-hat.svg';

// Новогоднее оформление (holiday). Стили — src/holiday.css, включение — utils/holiday.ts.
// Вне праздников компоненты ничего не рендерят.

// Снежинки с фиксированным «случайным» разбросом: одинаковые между ререндерами.
// 40 штук — максимум; на «Стандарте» CSS показывает первые 24, на «Минимуме» снега нет.
const FLAKES = Array.from({ length: 40 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 91.7 + n * 47.13) * 24634.6345) % 1 + 1) % 1;
  return {
    left: `${(r(1) * 100).toFixed(1)}%`,
    '--dur': `${(11 + r(2) * 13).toFixed(1)}s`,
    '--delay': `${(-r(3) * 24).toFixed(1)}s`,
    '--sway': `${Math.round(18 + r(4) * 40)}px`,
    '--o': (0.45 + r(5) * 0.45).toFixed(2),
  } as CSSProperties;
});

/** Падающий снег и сугроб внизу окна. Слой фиксированный и не перехватывает клики. */
export function HolidaySnow({ drift = true }: { drift?: boolean }) {
  const active = useHolidayActive();
  if (!active) return null;
  return (
    <div className="hl-snow-layer" aria-hidden="true">
      <div className="hl-snow">
        {FLAKES.map((style, i) => <i key={i} style={style} />)}
      </div>
      {drift && <div className="hl-drift" />}
    </div>
  );
}

/** Гирлянда с сосульками по нижней кромке шапки (родитель — position: relative) */
export function HolidayGarland() {
  const active = useHolidayActive();
  if (!active) return null;
  return (
    <div className="hl-garland" aria-hidden="true">
      <span className="g0" />
      <span className="g1" />
      <span className="g2" />
    </div>
  );
}

/** Пиксельная шапка Санты на верхушке логотипа (родитель — position: relative) */
export function HolidayHat() {
  const active = useHolidayActive();
  if (!active) return null;
  return <img src={santaHat} alt="" aria-hidden="true" draggable={false} className="hl-hat" />;
}
