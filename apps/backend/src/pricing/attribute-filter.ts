import type { LANGUAGES, VARIANTS } from '../binders/card-attributes';

export type Language = (typeof LANGUAGES)[number];
export type Variant = (typeof VARIANTS)[number];
export type PriceFilters = { language?: Language; variant?: Variant };

// Come i venditori dichiarano la lingua nel titolo. `search` sono i termini
// che eBay cerca in alternativa tra loro.
const LANGUAGE_TERMS: Record<Language, { pattern: RegExp; search: string[] }> = {
  IT: { pattern: /\b(ita|italian[oa]?)\b/i, search: ['ita', 'italiano', 'italiana'] },
  EN: { pattern: /\b(eng|english|inglese)\b/i, search: ['eng', 'english', 'inglese'] },
  FR: { pattern: /\b(fr|fra|french|francese|fran[cç]ais[e]?)(?![a-zç])/i, search: ['fr', 'fra', 'francese'] },
  DE: { pattern: /\b(ger|deu|german|tedesco|tedesca|deutsch)\b/i, search: ['ger', 'tedesco', 'deutsch'] },
  ES: { pattern: /\b(esp|spa|spanish|spagnol[oa]|espa[nñ]ol)\b/i, search: ['esp', 'spagnolo', 'español'] },
  PT: { pattern: /\b(pt|portuguese|portoghese|portugu[eê]s)(?![a-zê])/i, search: ['pt', 'portoghese'] },
  JA: { pattern: /\b(jp|jpn|jap|japan|japanese|giapponese)\b/i, search: ['jap', 'giapponese', 'japanese'] },
  // Anche "T-Chinese"/"S-Chinese" come su Cardmarket, e 中文/繁中 nei titoli asiatici.
  ZH: { pattern: /\b(chn|chinese|cinese)\b|中文|繁中|繁體|简中|簡中/i, search: ['chinese', 'cinese'] },
};

const REVERSE = /\breverse\b/i;
const HOLO = /\b(holo|olo|holofoil|foil|olografic[ao])\b/i;
const FIRST_EDITION = /(\b(1st|first)\s*ed|\b(1\s*[aª°^]?|prima)\s*ed(iz|\b)|\bedizione\s*1\b)/i;

const VARIANT_MATCHES: Record<Variant, (title: string) => boolean> = {
  normal: (t) => !REVERSE.test(t) && !HOLO.test(t),
  holo: (t) => HOLO.test(t) && !REVERSE.test(t),
  reverse: (t) => REVERSE.test(t),
  firstEdition: (t) => FIRST_EDITION.test(t),
};

// Con un filtro lingua il titolo deve dichiarare quella lingua e nessun'altra:
// le inserzioni che non la dicono restano fuori.
export function matchesFilters(title: string, { language, variant }: PriceFilters): boolean {
  if (language) {
    const declared = Object.entries(LANGUAGE_TERMS)
      .filter(([, terms]) => terms.pattern.test(title))
      .map(([code]) => code);
    if (declared.length !== 1 || declared[0] !== language) return false;
  }
  return !variant || VARIANT_MATCHES[variant](title);
}

export function searchQuery(base: string, { language, variant }: PriceFilters): string {
  const parts = [base];
  if (variant === 'reverse') parts.push('reverse');
  if (language) parts.push(`(${LANGUAGE_TERMS[language].search.join(',')})`);
  return parts.join(' ');
}

// La ricerca sul sito non accetta le alternative tra parentesi: un solo termine.
export function websiteQuery(base: string, { language, variant }: PriceFilters): string {
  const parts = [base];
  if (variant === 'reverse') parts.push('reverse');
  if (language) parts.push(LANGUAGE_TERMS[language].search[0]);
  return parts.join(' ');
}
