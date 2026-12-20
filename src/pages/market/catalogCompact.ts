// Компактный снимок каталога (GET /games/catalog?v=2) → карточки в привычном виде.
//
// В обычном снимке у каждой из ~17 000 игр теги и языки лежали полными объектами:
// 60 МБ JSON и ~250 МБ памяти, лаунчер подвисал при открытии магазина. В компактном
// теги и языки — словари один раз на ответ, а у игр только номера, медиа нет вовсе. Здесь номера
// разворачиваются обратно в объекты, но ОБЩИЕ для всех игр: тег «Экшен» — один объект
// на весь каталог, а не 10 000 копий. Остальной код каталога ничего не замечает.

interface CompactCatalog {
  v: 2;
  /** [id, name, category] */
  tags: [number, string, string][];
  /** названия языков; у игр — индекс в этом списке */
  langs: string[];
  games: any[];
}

export const isCompactCatalog = (data: unknown): data is CompactCatalog =>
  !!data && typeof data === 'object' && (data as any).v === 2 && Array.isArray((data as any).games);

export function expandCompactCatalog(data: CompactCatalog): any[] {
  const tagById = new Map<number, { id: number; name: string; category: string }>();
  for (const [id, name, category] of data.tags || []) tagById.set(id, { id, name, category: category || 'regular' });

  // язык + флаги (интерфейс 1, озвучка 2, субтитры 4) — один объект на сочетание
  const langCache = new Map<number, { name: string; interface: boolean; audio: boolean; subtitles: boolean }>();
  const lang = (idx: number, flags: number) => {
    const key = idx * 8 + flags;
    let l = langCache.get(key);
    if (!l) {
      l = { name: data.langs[idx] ?? '', interface: !!(flags & 1), audio: !!(flags & 2), subtitles: !!(flags & 4) };
      langCache.set(key, l);
    }
    return l;
  };

  return data.games.map((g) => {
    // Обычная карточка содержит только известные теги. Сохраняем массив
    // точной длины, фильтруем лишь при пропусках в словаре.
    const tags = Array.isArray(g.tags) ? g.tags.map((id: number) => tagById.get(id)) : [];
    g.tags = tags.includes(undefined) ? tags.filter(Boolean) : tags;
    g.languages = Array.isArray(g.languages) ? g.languages.map(([i, f]: [number, number]) => lang(i, f)) : [];
    // медиа в компактном каталоге нет: поле остаётся пустым (undefined), и превью при
    // наведении догружает их у игры (useGameMedia). Пустой массив означал бы «медиа нет».
    return g;
  });
}
