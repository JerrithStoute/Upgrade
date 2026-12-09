/**
 * Languages people can read job messages in (My profile → Language). No database code here.
 * Messages are translated into each reader's language (src/lib/translate.ts); the program
 * itself stays in English.
 */
export const LANGUAGES = [
  { code: "en", name: "English", native: "English", translated: "Translated", showOriginal: "Show original" },
  { code: "es", name: "Spanish", native: "Español", translated: "Traducido", showOriginal: "Ver original" },
  { code: "pt", name: "Portuguese", native: "Português", translated: "Traduzido", showOriginal: "Ver original" },
  { code: "fr", name: "French", native: "Français", translated: "Traduit", showOriginal: "Voir l'original" },
  { code: "ht", name: "Haitian Creole", native: "Kreyòl ayisyen", translated: "Tradui", showOriginal: "Wè orijinal la" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt", translated: "Đã dịch", showOriginal: "Xem bản gốc" },
  { code: "zh", name: "Chinese", native: "中文", translated: "已翻译", showOriginal: "查看原文" },
  { code: "ko", name: "Korean", native: "한국어", translated: "번역됨", showOriginal: "원문 보기" },
  { code: "tl", name: "Tagalog", native: "Tagalog", translated: "Isinalin", showOriginal: "Tingnan ang orihinal" },
  { code: "ru", name: "Russian", native: "Русский", translated: "Переведено", showOriginal: "Показать оригинал" },
  { code: "uk", name: "Ukrainian", native: "Українська", translated: "Перекладено", showOriginal: "Показати оригінал" },
  { code: "pl", name: "Polish", native: "Polski", translated: "Przetłumaczono", showOriginal: "Pokaż oryginał" },
  { code: "ar", name: "Arabic", native: "العربية", translated: "مترجم", showOriginal: "عرض الأصل" },
  { code: "de", name: "German", native: "Deutsch", translated: "Übersetzt", showOriginal: "Original anzeigen" },
] as const;

export type Lang = (typeof LANGUAGES)[number]["code"];
export const isLang = (c: unknown): c is Lang => LANGUAGES.some((l) => l.code === c);
/** A person's reading language: English unless they picked another. */
export const langOf = (c: string | null | undefined): Lang => (isLang(c) ? c : "en");
export const langName = (c: string | null | undefined) => LANGUAGES.find((l) => l.code === c)?.name ?? "another language";

/** Saved translations: { es: "…", en: "…" }; anything broken reads as none. */
export function parseTranslations(json: string | null | undefined): Partial<Record<Lang, string>> {
  try {
    const v = json ? JSON.parse(json) : null;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([k, t]) => isLang(k) && typeof t === "string" && t.trim())) as Partial<Record<Lang, string>>;
  } catch {
    return {};
  }
}

/**
 * What one reader sees of a message: its text in their language when there's a translation
 * (and the language it came from), else the original.
 */
export function messageFor(m: { body: string; lang?: string | null; translations?: string | null }, reader: string | null | undefined) {
  const want = langOf(reader);
  const from = m.lang && isLang(m.lang) ? m.lang : null;
  const t = from && from !== want ? parseTranslations(m.translations)[want] : undefined;
  return t ? { text: t, from: langName(from), original: m.body } : { text: m.body, from: null, original: null };
}

/** The "Translated · English · Show original" line, in the reader's own language. */
export function translatedLine(fromName: string, reader: string | null | undefined) {
  const me = LANGUAGES.find((l) => l.code === langOf(reader))!;
  const from = LANGUAGES.find((l) => l.name === fromName);
  return { label: `${me.translated} · ${from?.native ?? fromName}`, show: me.showOriginal };
}

/** The languages that still need a translation: every reader's, minus the one it's written in. */
export function targetsFor(source: string, readers: (string | null | undefined)[]): Lang[] {
  return [...new Set(readers.map(langOf))].filter((l) => l !== source);
}
