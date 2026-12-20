import { createContext, useContext, useEffect, useRef } from 'react';
import type { BpAction } from './input';

export type KeyboardRequest = {
  title: string;
  value: string;
  onChange: (v: string) => void;
  onDone?: (v: string) => void;
};

/** Обработчик действия экрана: true — действие обработано, дальше не передаём */
export type BpHandler = (a: BpAction) => boolean;

export type BpApi = {
  /** Открыть экран игры (каталожный id) */
  openGame: (gameId: number) => void;
  /** Экранная клавиатура для поиска */
  openKeyboard: (req: KeyboardRequest) => void;
  toast: (text: string) => void;
  /** Выйти из режима (path — открыть этот маршрут в обычном интерфейсе) */
  exit: (path?: string) => void;
  /** Подключён геймпад — подсказки кнопок в его обозначениях */
  pad: boolean;
  addHandler: (fn: BpHandler) => () => void;
};

export const BpCtx = createContext<BpApi | null>(null);

export function useBp(): BpApi {
  const v = useContext(BpCtx);
  if (!v) throw new Error('useBp вне Big Picture');
  return v;
}

/** Свой обработчик действий, пока active (последний добавленный спрашивается первым) */
export function useBpHandler(fn: BpHandler, active: boolean) {
  const { addHandler } = useBp();
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    return addHandler((a) => ref.current(a));
  }, [active, addHandler]);
}
