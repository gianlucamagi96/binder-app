// Ricerca delle carte su un indice in memoria di tutto il catalogo di una
// lingua. TCGdex offre solo "il nome contiene", senza ordine di rilevanza:
// qui si cerca per nome, espansione (nome, sigla o codice) e numero di
// collezione insieme, si tollerano gli errori di battitura e si ordinano i
// risultati per pertinenza e data di uscita.
import { cardImageUrl } from './card-images';
import { isPromoSet } from './catalog-language';

export type IndexedSet = {
  id: string;
  name: string;
  releaseDate: string;
  official: number | null;
  abbreviation: string | null;
  /** Nome inglese delle espansioni giapponesi e cinesi, cercabile come il nome. */
  alias?: string | null;
};

export type IndexedCard = {
  id: string;
  localId: string;
  name: string;
  image: string | null;
  set: IndexedSet;
  /** Nome normalizzato e sue parole, per il confronto con la query. */
  nameNorm: string;
  /** Nome inglese normalizzato (carte giapponesi e cinesi), se noto. */
  aliasNorm: string | null;
  /** Parole del nome e del nome inglese. */
  nameWords: string[];
  /** Numero di collezione normalizzato ("025" → "25", "TG03" → "tg3"). */
  number: string;
  /** Chiavi dei tag automatici (card-tags.ts). */
  tags: string[];
};

type SetKeys = { id: string; abbreviation: string | null; words: string[] };

export type CardIndex = {
  cards: IndexedCard[];
  sets: Map<string, { set: IndexedSet; keys: SetKeys }>;
  /** Parole dei tag (normalizzate, anche di più parole) → chiavi dei tag. */
  vocabulary: Map<string, string[]>;
};

export type RawCard = {
  id: string;
  localId: string;
  name: string;
  image?: string | null;
  /** URL dell'immagine già pronto (carte fuori da TCGdex): vince su `image`. */
  imageUrl?: string | null;
  /** Nome inglese di una carta giapponese o cinese. */
  alias?: string | null;
  /** Chiavi dei tag automatici. */
  tags?: string[];
};

export type CardSort = 'relevance' | 'newest' | 'oldest';

export type SetFacet = { id: string; name: string; count: number };

export type CardSearchOptions = {
  sort?: CardSort;
  /** Solo carte di queste espansioni (id TCGdex). */
  setIds?: string[];
  /**
   * Carte che soddisfano già alcune parole della query, trovate per altra
   * via (es. specie giapponesi cercate con il nome inglese).
   */
  preMatched?: { ids: Set<string>; tokens: string[] };
  /** Tag personali dell'utente: parole normalizzate → id delle carte (con prefisso). */
  personal?: Map<string, Set<string>>;
};

export type CardSearchResult = {
  hits: IndexedCard[];
  /** Nessuna corrispondenza esatta: i risultati tollerano errori di battitura. */
  approximate: boolean;
  facets: SetFacet[];
};

const KATAKANA_OFFSET = 0x60;

/**
 * Minuscole, senza accenti né punteggiatura; hiragana convertiti in katakana
 * e caratteri a mezza larghezza normalizzati, così "ぴかちゅう" trova
 * "ピカチュウ" e "Pokémon" trova "pokemon".
 */
export function normalizeText(value: string): string {
  return value
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + KATAKANA_OFFSET))
    .replace(/['’`]/g, '')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/[^\p{L}\p{N}/.#★☆]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** "025" → "25", "TG03" → "tg3", "#4" → "4": lo stesso numero scritto in modi diversi. */
export function normalizeNumber(value: string): string {
  return value
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/(^|\D)0+(?=\d)/g, '$1');
}

const JAPANESE = /[぀-ヿ㐀-鿿]/;

export function buildCardIndex(
  rawCards: RawCard[],
  sets: IndexedSet[],
  excludedSetIds: Set<string>,
  toAppId: (id: string) => string = (id) => id,
  tagTerms: (key: string) => string[] = () => [],
): CardIndex {
  const setMap = new Map<string, { set: IndexedSet; keys: SetKeys }>();
  for (const set of sets) {
    setMap.set(set.id, {
      set,
      keys: {
        id: set.id.toLowerCase(),
        abbreviation: set.abbreviation ? set.abbreviation.toLowerCase() : null,
        // Le promo giapponesi e cinesi non hanno "promo" nel nome: si aggiunge.
        words: [
          ...normalizeText(set.name).split(' ').filter(Boolean),
          ...(set.alias ? normalizeText(set.alias).split(' ').filter(Boolean) : []),
          ...(isPromoSet(set.name) ? ['promo'] : []),
        ],
      },
    });
  }

  const cards: IndexedCard[] = [];
  for (const raw of rawCards) {
    // Gli id carta TCGdex sono "<id set>-<numero>".
    if (!raw.id.endsWith(`-${raw.localId}`)) continue;
    const setId = raw.id.slice(0, raw.id.length - raw.localId.length - 1);
    if (excludedSetIds.has(setId)) continue;
    let entry = setMap.get(setId);
    if (!entry) {
      // Espansione senza dettaglio (TCGdex non l'ha restituito): la carta resta cercabile.
      const set = { id: setId, name: setId, releaseDate: '', official: null, abbreviation: null };
      entry = { set, keys: { id: setId.toLowerCase(), abbreviation: null, words: [] } };
      setMap.set(setId, entry);
    }
    const nameNorm = normalizeText(raw.name);
    const aliasNorm = raw.alias ? normalizeText(raw.alias) : null;
    cards.push({
      id: toAppId(raw.id),
      localId: raw.localId,
      name: raw.name,
      image: raw.imageUrl !== undefined ? raw.imageUrl : cardImageUrl(toAppId(raw.id), raw.image, 'low'),
      set: entry.set,
      nameNorm,
      aliasNorm,
      nameWords: [nameNorm, aliasNorm ?? ''].join(' ').split(' ').filter(Boolean),
      number: normalizeNumber(raw.localId),
      tags: raw.tags ?? [],
    });
  }

  const vocabulary = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const card of cards) {
    for (const key of card.tags) {
      if (seen.has(key)) continue;
      seen.add(key);
      for (const term of tagTerms(key)) {
        const keys = vocabulary.get(term);
        if (!keys) vocabulary.set(term, [key]);
        else if (!keys.includes(key)) keys.push(key);
      }
    }
  }
  return { cards, sets: setMap, vocabulary };
}

/** Distanza di Damerau-Levenshtein (con trasposizioni adiacenti), interrotta oltre `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (j === 0 ? i : 0)),
  );
  for (let j = 0; j < cols; j += 1) d[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, d[i - 2][j - 2] + 1);
      }
      d[i][j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

function fuzzyBudget(token: string): number {
  if (token.length >= 8) return 2;
  if (token.length >= 4) return 1;
  return 0;
}

type TokenMatch = {
  score: number;
  field: 'name' | 'set' | 'number';
  approximate: boolean;
  /** Parola del nome trovata: la query stessa o, con un errore di battitura, quella corretta. */
  word?: string;
};

// Punteggi: contano più il nome esatto e il numero completo ("025/165").
const SCORE = {
  nameWord: 30,
  namePrefix: 20,
  nameSubstring: 10,
  nameFuzzy: 8,
  setCode: 25,
  setWord: 18,
  setPrefix: 10,
  number: 22,
  numberWithTotal: 40,
  exactName: 100,
  namePhrasePrefix: 40,
  /** Per parola: tag generico, illustratore o allenatore, tag personale. */
  tag: 20,
  tagSpecific: 25,
  personalTag: 35,
};

const tagWordScore = (key: string) =>
  key.startsWith('illus:') || key.startsWith('owner:') ? SCORE.tagSpecific : SCORE.tag;

function matchName(token: string, card: IndexedCard, fuzzy: boolean): TokenMatch | null {
  const exact = { field: 'name', approximate: false, word: token } as const;
  if (card.nameWords.includes(token)) return { ...exact, score: SCORE.nameWord };
  if (card.nameWords.some((word) => word.startsWith(token))) {
    return { ...exact, score: SCORE.namePrefix };
  }
  const minSubstring = JAPANESE.test(token) ? 1 : 3;
  if (
    token.length >= minSubstring &&
    (card.nameNorm.includes(token) || card.aliasNorm?.includes(token))
  ) {
    return { ...exact, score: SCORE.nameSubstring };
  }
  const budget = fuzzy ? fuzzyBudget(token) : 0;
  if (budget > 0) {
    const word = card.nameWords.find((candidate) => editDistance(token, candidate, budget) <= budget);
    if (word) return { score: SCORE.nameFuzzy, field: 'name', approximate: true, word };
  }
  return null;
}

function matchSet(token: string, keys: SetKeys): number {
  if (token === keys.id || token === keys.abbreviation) return SCORE.setCode;
  if (keys.words.includes(token)) return SCORE.setWord;
  if (token.length >= 3 && keys.words.some((word) => word.startsWith(token))) return SCORE.setPrefix;
  return 0;
}

const WITH_TOTAL = /^#?([a-z]*\d+[a-z]?)\/([a-z]*)(\d+)$/;

function matchNumber(token: string, card: IndexedCard): number {
  const withTotal = WITH_TOTAL.exec(token);
  if (withTotal) {
    if (normalizeNumber(withTotal[1]) !== card.number) return 0;
    const total = Number(withTotal[3]);
    // Il totale stampato è quello ufficiale del set (le secret rare lo
    // superano): con un totale diverso è la stessa posizione di un altro set,
    // e le promo senza totale non corrispondono.
    return card.set.official === total ? SCORE.numberWithTotal : 0;
  }
  // Numeri fatti di sole lettere: le Mew "R/RGB", "G/RGB", "B/RGB" della
  // 30th Celebration. "rgb" da solo le indica tutte e tre.
  if (!/\d/.test(card.number)) {
    const letters = LETTER_NUMBER.exec(token);
    if (letters && letters[1] === card.number) return letters[2] ? SCORE.numberWithTotal : SCORE.number;
    if (token === 'rgb' && RGB_NUMBERS.has(card.number)) return SCORE.number;
    return 0;
  }
  if (!/\d/.test(token)) return 0;
  return normalizeNumber(token) === card.number ? SCORE.number : 0;
}

const LETTER_NUMBER = /^([a-z]+)(?:\/([a-z]+))?$/;
const RGB_NUMBERS = new Set(['r', 'g', 'b']);

function tokenize(query: string): string[] {
  return normalizeText(query).split(' ').filter(Boolean);
}

/** Parole della query che non indicano un'espansione né un numero: il "nome". */
const PROMO_WORDS = new Set(['promo', 'promos']);

/** Parti della query: una parola, o le parole di un tag ("shinji kanda", "full art"). */
type Segment = {
  tokens: string[];
  /** Posizione della prima parola nella query. */
  start: number;
  tagKeys: string[];
  personal: Set<string> | null;
};

const MAX_TAG_WORDS = 4;

// Si prende, da sinistra, la frase più lunga che è un tag: "fase 1" è lo
// stadio, non "fase" più il numero 1.
function segmentQuery(
  tokens: string[],
  vocabulary: Map<string, string[]>,
  personal?: Map<string, Set<string>>,
): Segment[] {
  let maxWords = MAX_TAG_WORDS;
  for (const phrase of personal?.keys() ?? []) maxWords = Math.max(maxWords, phrase.split(' ').length);
  const segments: Segment[] = [];
  let i = 0;
  while (i < tokens.length) {
    let segment: Segment = { tokens: [tokens[i]], start: i, tagKeys: [], personal: null };
    for (let length = Math.min(maxWords, tokens.length - i); length >= 1; length -= 1) {
      const phrase = tokens.slice(i, i + length).join(' ');
      const tagKeys = vocabulary.get(phrase);
      const own = personal?.get(phrase);
      if (tagKeys || own) {
        segment = { tokens: tokens.slice(i, i + length), start: i, tagKeys: tagKeys ?? [], personal: own ?? null };
        break;
      }
    }
    segments.push(segment);
    i += segment.tokens.length;
  }
  return segments;
}

export function nameTokens(index: CardIndex, query: string): string[] {
  const setKeys = [...index.sets.values()].map((entry) => entry.keys);
  // Le parole dei tag ("kanda", "fuoco", "sar") non fanno parte del nome.
  const untagged = segmentQuery(tokenize(query), index.vocabulary)
    .filter((segment) => segment.tagKeys.length === 0)
    .flatMap((segment) => segment.tokens);
  return untagged.filter(
    (token) =>
      !/\d/.test(token) &&
      // "pikachu promo": "promo" filtra l'espansione, non fa parte del nome.
      !PROMO_WORDS.has(token) &&
      !setKeys.some((keys) => token === keys.id || token === keys.abbreviation),
  );
}

function scoreCards(
  index: CardIndex,
  tokens: string[],
  segments: Segment[],
  fuzzy: boolean,
  preMatched: CardSearchOptions['preMatched'],
) {
  // Le espansioni sono poche centinaia: il confronto si fa una volta per set.
  const setScores = new Map<string, number[]>();
  for (const [id, entry] of index.sets) {
    setScores.set(
      id,
      tokens.map((token) => matchSet(token, entry.keys)),
    );
  }

  const scored: { card: IndexedCard; score: number; approximate: boolean }[] = [];
  for (const card of index.cards) {
    const pre = preMatched?.ids.has(card.id) ? preMatched.tokens : null;
    const cardSetScores = setScores.get(card.set.id)!;

    // Una parola: nome, espansione o numero, il migliore.
    const matchToken = (i: number) => {
      const token = tokens[i];
      if (pre?.includes(token)) return { score: SCORE.nameWord, approximate: false, word: undefined };
      const options: TokenMatch[] = [];
      const name = matchName(token, card, fuzzy);
      if (name) options.push(name);
      if (cardSetScores[i] > 0) options.push({ score: cardSetScores[i], field: 'set', approximate: false });
      const number = matchNumber(token, card);
      if (number > 0) options.push({ score: number, field: 'number', approximate: false });
      if (options.length === 0) return null;
      const best = options.reduce((a, b) => (b.score > a.score ? b : a));
      return { score: best.score, approximate: best.approximate, word: best.field === 'name' ? (best.word ?? token) : undefined };
    };

    let total = 0;
    let approximate = false;
    const nameParts: string[] = [];
    let matchedAll = true;

    for (const segment of segments) {
      // Il tag: personale, o automatico della carta.
      let tagTotal = 0;
      if (segment.personal?.has(card.id)) tagTotal = SCORE.personalTag * segment.tokens.length;
      for (const key of segment.tagKeys) {
        if (card.tags.includes(key)) tagTotal = Math.max(tagTotal, tagWordScore(key) * segment.tokens.length);
      }
      // Le stesse parole cercate nel nome, nell'espansione e nel numero.
      let plainTotal = 0;
      let plainApproximate = false;
      const plainParts: string[] = [];
      let plainMatched = true;
      for (let i = segment.start; i < segment.start + segment.tokens.length; i += 1) {
        const match = matchToken(i);
        if (!match) {
          plainMatched = false;
          break;
        }
        plainTotal += match.score;
        plainApproximate ||= match.approximate;
        if (match.word) plainParts.push(match.word);
      }
      if (plainMatched && plainTotal >= tagTotal) {
        total += plainTotal;
        approximate ||= plainApproximate;
        nameParts.push(...plainParts);
      } else if (tagTotal > 0) {
        total += tagTotal;
      } else {
        matchedAll = false;
        break;
      }
    }
    if (!matchedAll) continue;

    // Bonus se le parole del nome sono il nome intero o il suo inizio.
    if (nameParts.length > 0) {
      const phrase = nameParts.join(' ');
      if (phrase === card.nameNorm || phrase === card.aliasNorm) total += SCORE.exactName;
      else if (card.nameNorm.startsWith(phrase) || card.aliasNorm?.startsWith(phrase)) {
        total += SCORE.namePhrasePrefix;
      }
    }
    scored.push({ card, score: total, approximate });
  }
  return scored;
}

const numericPart = (localId: string) => {
  const match = /\d+/.exec(localId);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
};

function compareCards(sort: CardSort) {
  return (
    a: { card: IndexedCard; score: number },
    b: { card: IndexedCard; score: number },
  ) => {
    const byDate = b.card.set.releaseDate.localeCompare(a.card.set.releaseDate);
    const byNumber =
      a.card.set.id.localeCompare(b.card.set.id) ||
      numericPart(a.card.localId) - numericPart(b.card.localId) ||
      a.card.localId.localeCompare(b.card.localId);
    if (sort === 'newest') return byDate || b.score - a.score || byNumber;
    if (sort === 'oldest') return -byDate || b.score - a.score || byNumber;
    // Pertinenza; a parità, prima le carte con immagine e le più recenti.
    return (
      b.score - a.score || Number(!a.card.image) - Number(!b.card.image) || byDate || byNumber
    );
  };
}

const MAX_FACETS = 12;

export function searchCardIndex(
  index: CardIndex,
  query: string,
  options: CardSearchOptions = {},
): CardSearchResult {
  const tokens = tokenize(query);
  if (tokens.length === 0) return { hits: [], approximate: false, facets: [] };

  const segments = segmentQuery(tokens, index.vocabulary, options.personal);
  let scored = scoreCards(index, tokens, segments, false, options.preMatched);
  let approximate = false;
  if (scored.length === 0) {
    scored = scoreCards(index, tokens, segments, true, options.preMatched);
    approximate = scored.length > 0;
  }

  // Le espansioni dei risultati, prima del filtro: servono per cambiarlo.
  const counts = new Map<string, SetFacet & { releaseDate: string }>();
  for (const { card } of scored) {
    const facet = counts.get(card.set.id);
    if (facet) facet.count += 1;
    else {
      counts.set(card.set.id, {
        id: card.set.id,
        name: card.set.name,
        count: 1,
        releaseDate: card.set.releaseDate,
      });
    }
  }
  const facets = [...counts.values()]
    .sort((a, b) => b.count - a.count || b.releaseDate.localeCompare(a.releaseDate))
    .slice(0, MAX_FACETS)
    .map(({ id, name, count }) => ({ id, name, count }));

  const setFilter = options.setIds?.length ? new Set(options.setIds) : null;
  const filtered = setFilter ? scored.filter(({ card }) => setFilter.has(card.set.id)) : scored;
  filtered.sort(compareCards(options.sort ?? 'relevance'));

  return { hits: filtered.map(({ card }) => card), approximate, facets };
}
