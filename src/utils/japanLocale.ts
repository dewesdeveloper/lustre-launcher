// Нужна ли игре японская локаль — по тексту раздачи. Лаунчер тогда запускает игру «как на японской
// Windows» (electron/japanLocale.cjs), игроку ничего ставить не нужно.

type SourceLike = {
  description?: string;
  extras?: { title?: string; url?: string; description?: string }[] | null;
};

// «японская локаль», «японскую локаль», «локаль японии», «Japanese locale»; не «локализация»
const MENTION = /японск[а-яё]*\s+(?:системн[а-яё]*\s+)?локал(?:ь|и|ью|ей)(?![а-яё])|локал(?:ь|и|ью)\s+японии|japan(?:ese)?[\s-]+(?:system\s+)?locale/gi;
// «японская локаль не требуется», «работает без японской локали», "no Japanese locale needed";
// «не запускается без японской локали» — наоборот, нужна
const NOT_AFTER = /^[^.!?\n]{0,40}?(?:не\s+(?:требу|нужн|обязател|понадоб)|(?:is\s+)?(?:not|n['’]t)\s+(?:be\s+)?(?:required|needed|necessary))/i;
const NOT_BEFORE = /(?:(?<!не\s{1,3})(?:работает|запускается|ид[её]т|играется)\s+(?:и\s+)?без|не\s+(?:требует(?:ся)?|нужн[а-яё]*)|\bno|without|(?:not|n['’]t)\s+(?:need|require)(?:\s+(?:a|the))?)\s*$/i;

function mentions(text: string): boolean {
  for (const m of text.matchAll(MENTION)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 80);
    if (!NOT_BEFORE.test(before) && !NOT_AFTER.test(after)) return true;
  }
  return false;
}

export function needsJapanLocale(source: SourceLike | null | undefined): boolean {
  if (!source) return false;
  if (mentions(source.description || '')) return true;
  return (source.extras || []).some((e) => !!e && mentions([e.title, e.url, e.description].filter(Boolean).join('\n')));
}

/** Игра уже установлена, и неизвестно, из какой раздачи: да — только если локаль нужна всем */
export const allNeedJapanLocale = (sources: SourceLike[] | null | undefined): boolean =>
  !!sources?.length && sources.every(needsJapanLocale);
