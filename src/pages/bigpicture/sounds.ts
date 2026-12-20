// Звуки Big Picture: синтез WebAudio (utils/uiFx.ts) — без файлов; включаются и
// настраиваются там же, где звуки интерфейса (Настройки → Интерфейс).
import { playTones } from '../../utils/uiFx';

export type BpSound = 'move' | 'bump' | 'select' | 'back' | 'tab' | 'open' | 'intro' | 'launch' | 'error' | 'key';

let lastMove = 0;

export function bpSound(s: BpSound) {
  // быстрый проход по сетке (удержание стрелки) не должен «трещать»
  if (s === 'move' || s === 'key') {
    const now = performance.now();
    if (now - lastMove < 45) return;
    lastMove = now;
  }
  switch (s) {
    case 'move':
      playTones([{ freq: 1500, dur: 0.035, type: 'sine', gain: 0.55 }]);
      break;
    case 'key':
      playTones([{ freq: 1900, dur: 0.025, type: 'sine', gain: 0.45 }]);
      break;
    case 'bump':
      playTones([{ freq: 220, dur: 0.05, type: 'triangle', gain: 0.6 }]);
      break;
    case 'select':
      playTones([
        { freq: 880, dur: 0.05, type: 'triangle', gain: 0.9 },
        { freq: 1320, at: 0.04, dur: 0.08, type: 'triangle', gain: 0.8 },
      ]);
      break;
    case 'back':
      playTones([
        { freq: 1100, dur: 0.05, type: 'triangle', gain: 0.8 },
        { freq: 700, at: 0.04, dur: 0.08, type: 'triangle', gain: 0.7 },
      ]);
      break;
    case 'tab':
      playTones([{ freq: 520, to: 980, dur: 0.09, type: 'sine', gain: 0.8 }]);
      break;
    case 'open':
      playTones([{ freq: 330, to: 990, dur: 0.16, type: 'sine', gain: 0.7 }]);
      break;
    case 'intro':
      // аккорд с подъёмом: режим «включился»
      playTones([
        { freq: 110, to: 220, dur: 0.6, type: 'sawtooth', gain: 0.25 },
        { freq: 392, at: 0.12, dur: 0.5, type: 'sine', gain: 0.7 },
        { freq: 523, at: 0.22, dur: 0.5, type: 'sine', gain: 0.7 },
        { freq: 784, at: 0.32, dur: 0.6, type: 'sine', gain: 0.7 },
        { freq: 1047, at: 0.42, dur: 0.7, type: 'triangle', gain: 0.5 },
      ]);
      break;
    case 'launch':
      [523, 659, 784, 1047, 1319].forEach((f, i) => playTones([{ freq: f, at: i * 0.06, dur: 0.18, type: 'triangle', gain: 0.8 }]));
      break;
    case 'error':
      playTones([
        { freq: 200, dur: 0.1, type: 'sawtooth', gain: 0.6 },
        { freq: 150, at: 0.11, dur: 0.14, type: 'sawtooth', gain: 0.6 },
      ]);
      break;
  }
}
