// Logo di un'espansione quando TCGdex non lo ha (vedi
// scripts/generate-set-logos.js). Le espansioni italiane usano quello della
// stessa espansione inglese; quelle cinesi, che non hanno una fonte di loghi,
// quello della stessa espansione giapponese.
import type { CatalogLanguage } from './catalog-language';
import { supplementSet } from './catalog-supplement';
import { IT_SET_LOGOS } from './italian-fallbacks.data';
import { SET_LOGOS } from './set-logos.data';

let japaneseByCode: Map<string, string> | null = null;

// "SV2a F", "sval", "SV11B-tn" → logo giapponese con lo stesso codice.
function japaneseLogo(setId: string): string | undefined {
  japaneseByCode ??= new Map(
    Object.entries(SET_LOGOS)
      .filter(([key]) => key.startsWith('ja:'))
      .map(([key, url]) => [key.slice(3).toUpperCase(), url]),
  );
  const code = setId.replace(/-tn$/, '').replace(/\s+/g, '').toUpperCase();
  return japaneseByCode.get(code) ?? japaneseByCode.get(code.replace(/F$/, ''));
}

/** Logo da usare quando TCGdex non ne dà uno; null se non c'è. */
export function setLogo(lang: CatalogLanguage, setId: string): string | null {
  if (lang === 'en' || lang === 'ja') return SET_LOGOS[`${lang}:${setId}`] ?? null;
  if (lang === 'it') return IT_SET_LOGOS[setId] ?? SET_LOGOS[`en:${setId}`] ?? null;
  if (lang === 'zh-tw') return japaneseLogo(setId) ?? null;
  const twin = supplementSet(lang, setId)?.japaneseTwin;
  return twin ? (japaneseLogo(twin) ?? null) : null;
}

/** Espansione con il logo, se ne manca uno e c'è un'alternativa. */
export function withLogo<T extends { id: string; logo: string | null }>(
  expansion: T,
  lang: CatalogLanguage,
): T {
  if (expansion.logo) return expansion;
  const logo = setLogo(lang, expansion.id);
  return logo ? { ...expansion, logo } : expansion;
}
