// Поиск по каталогу игр. Простое вхождение подстроки не находило игру при опечатке,
// другом порядке слов, «ё», знаках препинания, русской раскладке или кириллице вместо
// латиницы. Здесь:
//   - нормализация: регистр, ё→е, диакритика, знаки препинания, римские цифры (III → 3);
//   - слова запроса ищутся в любом порядке, каждое — по началу слова или внутри;
//   - опечатки: 1 ошибка в словах от 4 букв, 2 — от 8 (Дамерау — Левенштейн);
//   - «не та раскладка» (ыекфн → stray) и транслитерация (сталкер → stalker);
//   - аббревиатуры: gta → Grand Theft Auto, rdr2 → Red Dead Redemption 2, mw2 → Modern Warfare 2,
//     cs → Counter-Strike; цифра слитно с названием (witcher3 → witcher 3); игровой жаргон
//     (ведьмак → witcher, колда → call of duty);
//   - оценка релевантности: точное название > начало названия > слова названия >
//     аббревиатура > опечатки > разработчик, издатель, теги, языки, год > описание.

export type SearchableGame = {
  title?: string;
  developer?: string;
  publisher?: string;
  tags?: { name?: string }[];
  description?: string;
  release_date?: string | null;
  age_rating?: string;
  languages?: { name?: string }[];
};

/**
 * Значение словаря только по его собственному ключу. Обычный obj[w] для слов вроде «constructor»
 * или «tostring» из названий и описаний игр отдаёт функцию из Object.prototype — поиск падал
 * (w.startsWith is not a function) и каталог показывал чёрный экран.
 */
const own = <T,>(dict: Record<string, T>, key: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined;

/** Как игроки называют игры — запрос заменяется на официальное название (ищем оба варианта) */
const ALIASES: Record<string, string> = {
  ведьмак: 'witcher', киберпанк: 'cyberpunk', майнкрафт: 'minecraft', майн: 'minecraft',
  кс: 'counter strike', ксго: 'counter strike global offensive', контра: 'counter strike',
  колда: 'call of duty', калда: 'call of duty', батла: 'battlefield', батлфилд: 'battlefield',
  гта: 'grand theft auto', мв: 'mw', бо: 'bo', witcher: 'ведьмак', tes: 'elder scrolls', рдр: 'red dead redemption', тес: 'elder scrolls', фоллаут: 'fallout',
  ассасин: 'assassins creed', ассасины: 'assassins creed', резидент: 'resident evil', обитель: 'resident evil',
  дарк: 'dark', соулс: 'souls', дарксоулс: 'dark souls', элден: 'elden', ринг: 'ring',
  халф: 'half', лайф: 'life', халфлайф: 'half life', хл: 'half life', нфс: 'need for speed',
  мк: 'mortal kombat', террария: 'terraria', стардью: 'stardew', сабнавтика: 'subnautica',
  csgo: 'counter strike global offensive', cod: 'call of duty', nfs: 'need for speed',
  mk: 'mortal kombat', hl: 'half life', ac: 'assassins creed', re: 'resident evil',
};

/** Служебные слова, которые часто пропускают в аббревиатурах: Call of Duty → CoD и CD */
const STOP = new Set(['the', 'of', 'a', 'an', 'and', 'in', 'on', 'to', 'for', 'и', 'в', 'на']);

const ROMAN: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' };

/** Нормализовать строку: нижний регистр, без диакритики и знаков, ё→е */
export function normalize(s: string): string {
  return String(s || '')
    .toLowerCase()
    // аббревиатура через точки: S.T.A.L.K.E.R. → stalker
    .replace(/(^|[^\p{L}])((?:\p{L}\.){2,}\p{L}?)/gu, (_m, pre: string, acr: string) => pre + acr.replace(/\./g, ''))
    .replace(/ё/g, 'е')
    .replace(/й/g, '') // й при разложении стала бы «и» + знак — бережём её
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // диакритика: Pokémon → pokemon
    .replace(//g, 'й')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '') // Assassin's → assassins
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const words = (s: string) => normalize(s).split(' ').filter(Boolean).map((w) => own(ROMAN, w) || w);

// ---------- раскладка и транслитерация ----------

const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';
const swapMap = new Map<string, string>();
for (let i = 0; i < EN.length; i++) { swapMap.set(EN[i], RU[i]); swapMap.set(RU[i], EN[i]); }

/** Текст, набранный не в той раскладке: «ыекфн» → «stray», «ghbdtn» → «привет» */
export function swapLayout(s: string): string {
  return [...String(s || '').toLowerCase()].map((ch) => swapMap.get(ch) ?? ch).join('');
}

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
/** Кириллица латиницей: «сталкер» → «stalker», «майнкрафт» → «maynkraft» */
export function translit(s: string): string {
  return [...normalize(s)].map((ch) => own(TRANSLIT, ch) ?? ch).join('');
}

// ---------- сравнение слов ----------

/** Расстояние Дамерау — Левенштейна с ранним выходом, если превышен предел */
// Строки матрицы расстояния — общие для всех вызовов: раньше на каждое сравнение слов
// создавались новые массивы, и поиск по 17 000 игр с опечатками занимал 1–3 с на букву.
let rowA = new Int32Array(64), rowB = new Int32Array(64), rowC = new Int32Array(64);

/** Расстояние Дамерау–Левенштейна (с перестановкой соседних букв), но не дальше max: тогда max + 1 */
function distance(a: string, b: string, max: number, bLen = b.length): number {
  if (Math.abs(a.length - bLen) > max) return max + 1;
  if (bLen + 1 > rowA.length) {
    rowA = new Int32Array(bLen * 2 + 2); rowB = new Int32Array(bLen * 2 + 2); rowC = new Int32Array(bLen * 2 + 2);
  }
  let prev2 = rowA, prev = rowB, cur = rowC;
  for (let j = 0; j <= bLen; j++) { prev[j] = j; prev2[j] = 0; }
  for (let i = 1; i <= a.length; i++) {
    const ai = a.charCodeAt(i - 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= bLen; j++) {
      const bj = b.charCodeAt(j - 1);
      let v = prev[j - 1] + (ai === bj ? 0 : 1);
      if (prev[j] + 1 < v) v = prev[j] + 1;
      if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
      if (i > 1 && j > 1 && ai === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === bj && prev2[j - 2] + 1 < v) v = prev2[j - 2] + 1;
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev2; prev2 = prev; prev = cur; cur = t;
  }
  return prev[bLen];
}

// Счётчики букв для быстрой отсечки (bagFar): общие, после каждого вызова обнуляются
const bag = new Int32Array(65536);

/**
 * Слова заведомо дальше max правок: столько букв одного нет в другом (без учёта порядка),
 * что опечатками не объяснить. Это нижняя граница расстояния — за O(n+m) вместо матрицы,
 * отсекает почти все пары слов, не меняя результата.
 */
function bagFar(a: string, b: string, max: number, bLen: number): boolean {
  for (let i = 0; i < a.length; i++) bag[a.charCodeAt(i)]++;
  for (let j = 0; j < bLen; j++) bag[b.charCodeAt(j)]--;
  let plus = 0, minus = 0;
  for (let i = 0; i < a.length; i++) { const c = a.charCodeAt(i); if (bag[c] > 0) { plus += bag[c]; } bag[c] = 0; }
  for (let j = 0; j < bLen; j++) { const c = b.charCodeAt(j); if (bag[c] < 0) { minus -= bag[c]; } bag[c] = 0; }
  return Math.max(plus, minus) > max;
}

/**
 * Словарь всех слов названий, тегов, языков и разработчиков каталога (наполняет prepare).
 * Опечатки проверяем не у каждой игры (~60 слов × 17 000 игр × варианты запроса — миллионы
 * сравнений, 1–3 с на букву), а один раз по словарю: какие слова похожи на слово запроса.
 * Дальше у игры только поиск её слов в готовом наборе. Результат тот же.
 */
const vocab: string[] = [];
// Издатели, теги и языки повторяются в тысячах записей. В поисковом
// индексе храним ссылки на слова словаря вместо отдельных строк.
const vocabIndex = new Map<string, number>();
function addVocab(ws: string[]) {
  for (let i = 0; i < ws.length; i++) {
    const word = ws[i];
    const index = vocabIndex.get(word);
    if (index === undefined) {
      vocabIndex.set(word, vocab.length);
      vocab.push(word);
    } else ws[i] = vocab[index];
  }
}

/** Слова словаря, похожие на q с опечаткой (целиком или началом); досчитывает новые слова */
const typoSets = new Map<string, { upTo: number; hits: Set<string> }>();
function typoHits(q: string, typos: number): Set<string> {
  let e = typoSets.get(q);
  if (!e) {
    if (typoSets.size > 500) typoSets.clear();
    e = { upTo: 0, hits: new Set() };
    typoSets.set(q, e);
  }
  for (let i = e.upTo; i < vocab.length; i++) {
    const w = vocab[i];
    if ((!bagFar(q, w, typos, w.length) && distance(q, w, typos) <= typos)
      // начало слова длиной с запрос — без среза строки: считаем по первым q.length буквам
      || (w.length > q.length && !bagFar(q, w, typos, q.length) && distance(q, w, typos, q.length) <= typos)) {
      e.hits.add(w);
    }
  }
  e.upTo = vocab.length;
  return e.hits;
}

const allowedTypos = (len: number) => (len >= 8 ? 2 : len >= 4 ? 1 : 0);
const isNum = (w: string) => /^\d+$/.test(w);

/**
 * Насколько слово запроса совпадает со словами поля: 3 — слово целиком, 2 — начало слова,
 * 1.5 — внутри слова (от 3 букв), 1 — с опечаткой; 0 — нет.
 */
function matchWord(q: string, fieldWords: string[]): number {
  // число — только целиком: «2023» не должно находить 2033, 2013 и все игры 2024 года
  if (isNum(q)) return fieldWords.includes(q) ? 3 : 0;
  let best = 0;
  for (const w of fieldWords) {
    if (w === q) return 3;
    if (w.startsWith(q)) best = 2;
    // q — одно слово. Вхождение не пересекает пробел между словами.
    else if (!best && q.length >= 3 && w.includes(q)) best = 1.5;
  }
  if (best) return best;
  const typos = allowedTypos(q.length);
  if (typos) {
    // опечатка в целом слове или в начале длинного слова («witchr» → «witcher»)
    const hits = typoHits(q, typos);
    if (hits.size) for (const w of fieldWords) if (hits.has(w)) return 1;
  }
  return 0;
}

type Prepared = {
  title: string[]; titleJoined: string; titleTr: string; other: string[];
  /** аббревиатуры названия: целиком (gta5) и подряд идущих слов (mw2, rdr) */
  acrFull: string[]; acrParts: string[];
  desc: string[];
};

/** Первые буквы слов; числа целиком: grand theft auto 5 → gta5 */
const initials = (ws: string[]) => ws.map((w) => (/^\d+$/.test(w) ? w : w[0])).join('');

function acronyms(title: string[]): { full: string[]; parts: string[] } {
  const noStop = title.filter((w) => !STOP.has(w));
  const full = [...new Set([initials(title), initials(noStop)])].filter((a) => a.length >= 2);
  const parts = new Set<string>();
  for (const ws of [title, noStop]) {
    for (let i = 0; i < ws.length; i++) {
      for (let j = i + 2; j <= Math.min(ws.length, i + 6); j++) parts.add(initials(ws.slice(i, j)));
    }
  }
  // Большинство названий дают лишь несколько вариантов. Не держим
  // отдельную хеш-таблицу для каждого названия после подготовки индекса.
  return { full, parts: [...parts] };
}

const uniq = (ws: string[]) => [...new Set(ws)];
const releaseYear = (d?: string | null) => (d && /^\d{4}/.test(d) ? d.slice(0, 4) : '');
const cache = new WeakMap<object, Prepared>();
const emptyDescription: string[] = [];

function prepare(g: SearchableGame): Prepared {
  const hit = cache.get(g);
  if (hit) return hit;
  const title = words(g.title || '');
  const other = uniq(words([
    g.developer, g.publisher, ...(g.tags || []).map((t) => t.name), ...(g.languages || []).map((l) => l.name),
    releaseYear(g.release_date), g.age_rating,
  ].filter(Boolean).join(' ')));
  addVocab(title);
  addVocab(other);
  const acr = acronyms(title);
  const desc = g.description ? [...new Set(words(g.description))] : emptyDescription;
  const p: Prepared = {
    title, titleJoined: title.join(' '), titleTr: translit(g.title || ''), other,
    acrFull: acr.full, acrParts: acr.parts, desc,
  };
  cache.set(g, p);
  return p;
}

const warmProgress = new WeakMap<readonly SearchableGame[], number>();

/**
 * Разобрать игры для поиска заранее, маленькими порциями в паузах. Без этого первая буква в
 * поиске разбирала сразу все ~17 000 игр (названия, теги, описания) — интерфейс замирал ~6 с.
 * Возобновляем с места остановки, пока каталог хранится в кэше.
 */
export function warmSearchIndex(games: readonly SearchableGame[]): () => void {
  let i = warmProgress.get(games) ?? 0;
  if (i >= games.length) return () => {};
  let timer = 0;
  let idle = 0;
  const step = (deadline?: IdleDeadline) => {
    const budget = deadline && !deadline.didTimeout ? Math.min(3, deadline.timeRemaining()) : 3;
    const end = performance.now() + budget;
    while (i < games.length && performance.now() < end) {
      const g = games[i++];
      if (g && typeof g === 'object') prepare(g);
    }
    warmProgress.set(games, i);
    if (i < games.length) schedule();
  };
  const schedule = () => {
    if (window.requestIdleCallback) idle = window.requestIdleCallback(step, { timeout: 500 });
    else timer = window.setTimeout(step, 16);
  };
  schedule();
  return () => {
    i = games.length;
    if (idle) (window as any).cancelIdleCallback?.(idle);
    if (timer) window.clearTimeout(timer);
  };
}

/** Слово запроса — аббревиатура названия: 2.5 — всё название (gta, gta5), 2 — часть (mw2) */
function matchAcronym(q: string, p: Prepared): number {
  if (q.length < 2 || q.length > 8 || !/^[a-zа-я]/.test(q)) return 0;
  if (p.acrFull.some((a) => a === q || (a.startsWith(q) && q.length >= 3))) return 2.5;
  if (p.acrParts.includes(q)) return 2;
  return 0;
}

/** В описании — только слово целиком или его начало (от 4 букв), без опечаток: описание длинное */
function matchDesc(q: string, desc: string[]): number {
  if (q.length < 3) return 0;
  for (const w of desc) {
    if (w === q) return 1.5;
    if (q.length >= 4 && w.startsWith(q)) return 1;
  }
  return 0;
}

/** Оценка одного варианта запроса; 0 — игра не подходит (каждое слово должно найтись) */
function scoreWords(qWords: string[], qJoined: string, p: Prepared): number {
  if (qWords.length === 0) return 0;
  let score = 0;
  for (const q of qWords) {
    const t = Math.max(matchWord(q, p.title), matchAcronym(q, p));
    const o = t ? 0 : matchWord(q, p.other);
    const d = t || o ? 0 : matchDesc(q, p.desc);
    if (!t && !o && !d) return 0;
    score += t ? t * 10 : o ? o * 3 : d;
  }
  // бонусы за совпадение всего названия
  if (p.titleJoined === qJoined) score += 100;
  else if (p.titleJoined.startsWith(qJoined)) score += 50;
  else if (p.titleJoined.includes(qJoined)) score += 20;
  return score;
}

export type CompiledQuery = {
  raw: string;
  variants: { words: string[]; joined: string; penalty: number }[];
  /** транслит всего запроса — для сравнения с названием целиком; считается один раз */
  tr?: string;
};

/** Разобрать запрос один раз: сам запрос, другая раскладка, транслит */
export function compileQuery(raw: string): CompiledQuery {
  const variants: CompiledQuery['variants'] = [];
  const add = (s: string, penalty: number) => {
    const w = words(s);
    const joined = w.join(' ');
    if (joined && !variants.some((v) => v.joined === joined)) variants.push({ words: w, joined, penalty });
  }
  // цифра слитно с буквами: witcher3 → witcher 3, 2033metro → 2033 metro
  const splitDigits = (s: string) => s.replace(/(\p{L})(\d)/gu, '$1 $2').replace(/(\d)(\p{L})/gu, '$1 $2');
  // жаргон и сокращения → официальное название: «колда мв2» → «call of duty мв2»
  const expand = (s: string) => words(s).map((w) => own(ALIASES, w) ?? w).join(' ');
  const base = [raw, swapLayout(raw)];
  add(raw, 1);
  add(swapLayout(raw), 0.8);
  if (/[а-яё]/i.test(raw)) add(translit(raw), 0.9);
  for (const b of base) {
    add(splitDigits(b), 0.95);
    add(expand(b), 0.95);
    add(expand(splitDigits(b)), 0.9);
  }
  // транслит — только от того, что набрано: от «не той раскладки» он даёт мусор (cs → сы → sy)
  if (/[а-яё]/i.test(raw)) {
    add(translit(expand(raw)), 0.85);
    add(translit(expand(splitDigits(raw))), 0.85);
  }
  return { raw, variants, tr: translit(raw).replace(/\s+/g, ' ') };
}

/** Рейтинг помогает близким совпадениям, но не создаёт новых результатов. */
export function catalogRelevance(score: number, rank: number): number {
  return score + Math.min(10, score * 0.2) * Math.max(0, Math.min(1, rank / 1000));
}

/** Релевантность игры запросу; 0 — не подходит */
export function scoreGame(g: SearchableGame, q: CompiledQuery): number {
  const p = prepare(g);
  let best = 0;
  for (const v of q.variants) {
    const s = scoreWords(v.words, v.joined, p) * v.penalty;
    if (s > best) best = s;
  }
  // кириллический запрос против латинского названия целиком («сталкер 2» → «stalker 2»)
  if (!best && q.variants.length) {
    const tr = q.tr ?? translit(q.raw).replace(/\s+/g, ' ');
    if (tr.length >= 4 && p.titleTr.includes(tr)) best = 15;
  }
  return best;
}
