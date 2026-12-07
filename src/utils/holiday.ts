// Новогоднее оформление лаунчера (снег, гирлянда, шапка на логотипе, иней, трей).
// Включается без пересборки: автоматически по датам (HOLIDAY_WINDOW) или вручную
// в «Настройки → Интерфейс». Выбор хранится локально — это свойство устройства.
//
// Как убрать после праздников: достаточно ничего не делать — вне окна дат оформление
// само выключено. Удалить совсем: этот файл, src/holiday.css, components/HolidayDecor.tsx,
// панель HolidaySettings в InterfaceTab и строки с пометкой «holiday» (поиск по слову).
//
// Всё оформление управляется атрибутами на <html>:
//   data-holiday="winter"        — оформление включено
//   data-holiday-snow="on"       — падает снег (CSS сам гасит его при min/simple/reduced-motion)
//   data-holiday-palette="ice"   — ледяная палитра вместо цветов темы

import { useSyncExternalStore } from 'react';
import { applyFxLevel, FX_LEVEL_KEY } from './uiFx';

export type HolidayMode = 'auto' | 'on' | 'off';
export type HolidayPalette = 'theme' | 'ice';

/** Окно дат для режима «Авто»: с 15 декабря по 14 января включительно (месяцы 1–12) */
export const HOLIDAY_WINDOW = { from: { m: 12, d: 15 }, to: { m: 1, d: 14 } };

export const HOLIDAY_MODE_KEY = 'lustre_holiday_mode';
export const HOLIDAY_SNOW_KEY = 'lustre_holiday_snow';
export const HOLIDAY_PALETTE_KEY = 'lustre_holiday_palette';
const CHANGED_EVENT = 'lustre:holiday-changed';
const KEYS = [HOLIDAY_MODE_KEY, HOLIDAY_SNOW_KEY, HOLIDAY_PALETTE_KEY];

export const HOLIDAY_MODE_OPTIONS: [HolidayMode, string, string][] = [
  ['auto', 'Авто', 'Само включается с 15 декабря по 14 января.'],
  ['on', 'Включено', 'Новогоднее оформление всегда, независимо от даты.'],
  ['off', 'Выключено', 'Обычный вид лаунчера даже в праздники.'],
];
export const HOLIDAY_PALETTE_OPTIONS: [HolidayPalette, string, string][] = [
  ['theme', 'Цвета темы', 'Гирлянда и снег поверх вашей темы лаунчера.'],
  ['ice', 'Ледяная', 'На праздники акцент меняется на холодный ледяной циан.'],
];

const read = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const write = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
  applyHoliday();
  try { window.dispatchEvent(new Event(CHANGED_EVENT)); } catch { /* ignore */ }
};

export function getHolidayMode(): HolidayMode {
  const v = read(HOLIDAY_MODE_KEY);
  return v === 'on' || v === 'off' ? v : 'auto';
}
export const setHolidayMode = (m: HolidayMode) => write(HOLIDAY_MODE_KEY, m);

export const getHolidaySnow = () => read(HOLIDAY_SNOW_KEY) !== '0';
export const setHolidaySnow = (on: boolean) => write(HOLIDAY_SNOW_KEY, on ? '1' : '0');

export const getHolidayPalette = (): HolidayPalette => (read(HOLIDAY_PALETTE_KEY) === 'ice' ? 'ice' : 'theme');
export const setHolidayPalette = (p: HolidayPalette) => write(HOLIDAY_PALETTE_KEY, p);

/** Попадает ли дата в окно праздников (окно переходит через Новый год) */
export function inHolidayWindow(date = new Date()): boolean {
  const v = (date.getMonth() + 1) * 100 + date.getDate();
  const from = HOLIDAY_WINDOW.from.m * 100 + HOLIDAY_WINDOW.from.d;
  const to = HOLIDAY_WINDOW.to.m * 100 + HOLIDAY_WINDOW.to.d;
  return from <= to ? v >= from && v <= to : v >= from || v <= to;
}

export function isHolidayActive(): boolean {
  const mode = getHolidayMode();
  return mode === 'on' || (mode === 'auto' && inHolidayWindow());
}

let lastTray: boolean | null = null;

/** Ставит атрибуты на <html> и переключает иконку в трее (только Electron) */
export function applyHoliday() {
  const root = document.documentElement;
  const active = isHolidayActive();
  if (active) {
    root.dataset.holiday = 'winter';
    root.dataset.holidaySnow = getHolidaySnow() ? 'on' : 'off';
    root.dataset.holidayPalette = getHolidayPalette();
  } else {
    delete root.dataset.holiday;
    delete root.dataset.holidaySnow;
    delete root.dataset.holidayPalette;
  }
  if (lastTray !== active) {
    lastTray = active;
    try { (window as any).electron?.setTrayHoliday?.(active); } catch { /* старый preload */ }
  }
}

/** Один раз при старте любого окна: применить и следить за сменой настроек и даты */
export function initHoliday() {
  // уровень эффектов обычно ставит MotionFX внутри MainLayout; экранам входа и гостевым
  // страницам он тоже нужен — по нему CSS гасит снег на «Минимуме»
  applyFxLevel();
  applyHoliday();
  window.addEventListener('storage', (e) => {
    if (e.key === FX_LEVEL_KEY) applyFxLevel();
    if (e.key && KEYS.includes(e.key)) {
      applyHoliday();
      window.dispatchEvent(new Event(CHANGED_EVENT));
    }
  });
  // лаунчер неделями висит в трее: раз в час проверяем, не наступили/не прошли ли праздники
  window.setInterval(() => {
    const was = document.documentElement.dataset.holiday === 'winter';
    applyHoliday();
    if (was !== isHolidayActive()) window.dispatchEvent(new Event(CHANGED_EVENT));
  }, 60 * 60 * 1000);
}

const subscribe = (cb: () => void) => {
  window.addEventListener(CHANGED_EVENT, cb);
  return () => window.removeEventListener(CHANGED_EVENT, cb);
};

/** true, пока новогоднее оформление включено (для условного рендера декора) */
export function useHolidayActive(): boolean {
  return useSyncExternalStore(subscribe, isHolidayActive, () => false);
}
