import { useState } from 'react';
import SettingsToggle from './SettingsToggle';
import {
  HOLIDAY_MODE_OPTIONS, HOLIDAY_PALETTE_OPTIONS,
  getHolidayMode, setHolidayMode, getHolidaySnow, setHolidaySnow,
  getHolidayPalette, setHolidayPalette, useHolidayActive,
  type HolidayMode, type HolidayPalette,
} from '../../../utils/holiday';
import { getFxLevel } from '../../../utils/uiFx';

/** «Настройки → Интерфейс»: новогоднее оформление (holiday, utils/holiday.ts) */
export default function HolidaySettings({ simple }: { simple: boolean }) {
  const [mode, setMode] = useState<HolidayMode>(getHolidayMode);
  const [snow, setSnow] = useState(getHolidaySnow);
  const [palette, setPalette] = useState<HolidayPalette>(getHolidayPalette);
  const active = useHolidayActive();

  const snowNote = simple
    ? 'Снег не показывается в упрощённом режиме.'
    : getFxLevel() === 'min'
      ? 'Снег не показывается при уровне эффектов «Минимум».'
      : 'Лёгкая CSS-анимация: замирает, когда окно лаунчера не в фокусе, и выключается при системной настройке «Меньше движения».';

  return (
    <div className="tl-panel p-[22px]">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h3 className="tl-head text-[11px] font-bold text-white" style={{ textShadow: 'var(--glow-sm)' }}>
          НОВОГОДНЕЕ ОФОРМЛЕНИЕ
        </h3>
        <span className={`tl-chip ${active ? 'ok' : ''}`}>{active ? 'Сейчас включено' : 'Сейчас выключено'}</span>
      </div>
      <p className="tl-term text-[15px] text-[var(--muted-2)] mb-4">
        Снег, гирлянда в шапке, шапка Санты на логотипе и праздничная иконка в трее.
      </p>
      <div className="tl-presets">
        {HOLIDAY_MODE_OPTIONS.map(([id, label, desc]) => (
          <button
            key={id}
            type="button"
            className={`tl-preset ${mode === id ? 'on' : ''}`}
            onClick={() => { setMode(id); setHolidayMode(id); }}
          >
            <span className="pt"><span className="dot" />{label}</span>
            <span className="pd">{desc}</span>
          </button>
        ))}
      </div>

      <div className={`mt-5 flex flex-col gap-4 ${active ? '' : 'opacity-40 pointer-events-none'}`}>
        <div className="tl-presets">
          {HOLIDAY_PALETTE_OPTIONS.map(([id, label, desc]) => (
            <button
              key={id}
              type="button"
              className={`tl-preset ${palette === id ? 'on' : ''}`}
              onClick={() => { setPalette(id); setHolidayPalette(id); }}
            >
              <span className="pt"><span className="dot" />{label}</span>
              <span className="pd">{desc}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <SettingsToggle
            label="Падающий снег"
            checked={snow}
            onChange={() => { const v = !snow; setSnow(v); setHolidaySnow(v); }}
          />
          <p className="tl-term text-[13px] text-[var(--muted-2)]">{snowNote}</p>
        </div>
      </div>
    </div>
  );
}
