import api from './index';

export type IndexGame = {
  id: number;
  title: string;
  developer: string;
  publisher: string;
  header_image: string;
  is_adult: boolean;
  tags: { name: string }[];
};

type Row = Omit<IndexGame, 'tags'> & { tags: string[] };

// The store and local game picker consume the same data. Keep one copy.
let cached: IndexGame[] | null = null;
let pending: Promise<IndexGame[]> | null = null;
export const peekIndex = () => cached;
function expireIndex() {
  cached = null;
}

export function loadIndex(): Promise<IndexGame[]> {
  if (cached) return Promise.resolve(cached);
  pending ??= api.get<Row[]>('/games/search-index').then(({ data }) => {
    const tags = new Map<string, { name: string }>();
    cached = (data || []).map(({ id, title, developer, publisher, header_image, is_adult, tags: names }) => ({
      id, title, developer, publisher, header_image, is_adult,
      tags: (names || []).map(name => {
        let tag = tags.get(name);
        if (!tag) {
          tag = { name };
          tags.set(name, tag);
        }
        return tag;
      }),
    }));
    window.setTimeout(expireIndex, 10 * 60_000);
    return cached;
  }).catch(() => []).finally(() => { pending = null; });
  return pending;
}
