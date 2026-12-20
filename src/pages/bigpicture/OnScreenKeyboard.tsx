import { useEffect, useRef, useState } from 'react';
import { Delete, Languages, Space } from 'lucide-react';
import type { KeyboardRequest } from './context';
import { useBp, useBpHandler } from './context';
import { Glyph } from './ui';
import { bpSound } from './sounds';

const LAYOUTS = {
  ru: ['1234567890', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю.-'],
  en: ['1234567890', 'qwertyuiop', 'asdfghjkl\'', 'zxcvbnm,.-:'],
};

/**
 * Экранная клавиатура: каждое изменение сразу уходит в onChange (поиск фильтрует на ходу).
 * Геймпад: A — нажать клавишу, X — стереть, Y — пробел, B — закрыть, ☰ — готово.
 * С обычной клавиатуры можно просто печатать.
 */
export default function OnScreenKeyboard({ req, onClose }: { req: KeyboardRequest; onClose: () => void }) {
  const bp = useBp();
  const [value, setValue] = useState(req.value);
  const [lang, setLang] = useState<'ru' | 'en'>(() => (/[a-z]/i.test(req.value) ? 'en' : 'ru'));
  const valueRef = useRef(value);
  valueRef.current = value;

  const set = (v: string) => {
    const next = v.slice(0, 80);
    bpSound('key');
    setValue(next);
    req.onChange(next);
  };
  const type = (ch: string) => set(valueRef.current + ch);
  const erase = () => set(valueRef.current.slice(0, -1));
  const done = () => { req.onDone?.(valueRef.current); onClose(); };

  // физическая клавиатура: печатаем прямо сюда
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key.length === 1) { e.preventDefault(); e.stopImmediatePropagation(); type(e.key); return; }
      if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); done(); return; }
      if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); erase(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useBpHandler((a) => {
    if (a === 'secondary') { erase(); return true; }
    if (a === 'search') { type(' '); return true; }
    if (a === 'menu') { done(); return true; }
    if (a === 'back') { onClose(); return true; }
    if (a === 'prevTab' || a === 'nextTab') { setLang((l) => (l === 'ru' ? 'en' : 'ru')); return true; }
    return false;
  }, true);

  const rows = LAYOUTS[lang];
  return (
    <div className="bp-layer bp-osk-layer" data-bp-scope>
      <div className="bp-osk">
        <div className="bp-osk-title">{req.title}</div>
        <div className="bp-osk-field">{value || <span className="muted">Начните вводить…</span>}<i className="bp-caret" /></div>
        <div className="bp-osk-keys">
          {rows.map((row, r) => (
            <div key={r} className="bp-osk-row">
              {row.split('').map((ch, c) => (
                <button key={ch} type="button" className="bp-key" data-bp-autofocus={r === 1 && c === 0 || undefined} onClick={() => type(ch)}>
                  {ch}
                </button>
              ))}
            </div>
          ))}
          <div className="bp-osk-row">
            <button type="button" className="bp-key wide" onClick={() => setLang((l) => (l === 'ru' ? 'en' : 'ru'))}>
              <Languages size={20} /> {lang === 'ru' ? 'EN' : 'RU'}
            </button>
            <button type="button" className="bp-key space" onClick={() => type(' ')}><Space size={22} /></button>
            <button type="button" className="bp-key wide" onClick={erase}><Delete size={20} /></button>
            <button type="button" className="bp-key wide" onClick={() => set('')}>Очистить</button>
            <button type="button" className="bp-key wide accent" onClick={done}>Готово</button>
          </div>
        </div>
        <div className="bp-osk-hints">
          <span><Glyph k="secondary" pad={bp.pad} /> Стереть</span>
          <span><Glyph k="search" pad={bp.pad} /> Пробел</span>
          <span><Glyph k="tabs" pad={bp.pad} /> Раскладка</span>
          <span><Glyph k="menu" pad={bp.pad} /> Готово</span>
          <span><Glyph k="back" pad={bp.pad} /> Закрыть</span>
        </div>
      </div>
    </div>
  );
}
