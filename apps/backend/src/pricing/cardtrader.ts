import type { Language, PriceFilters } from './attribute-filter';

/*
 * Funzioni pure per CardTrader: abbinamento delle espansioni, lettura delle
 * inserzioni e filtri. Il client (rete, cache) è in cardtrader.client.ts.
 */

/** Gioco Pokémon su CardTrader (GET /games). */
export const CARDTRADER_POKEMON_GAME = 5;

/** Condizioni Pokémon di CardTrader, dalla migliore alla peggiore. */
export const CARDTRADER_CONDITIONS = [
  'Mint',
  'Near Mint',
  'Slightly Played',
  'Moderately Played',
  'Played',
  'Heavily Played',
  'Poor',
] as const;

export type CardtraderExpansion = { id: number; game_id: number; code: string; name: string };

export type CardtraderBlueprint = {
  id: number;
  card_market_ids?: number[] | null;
  tcg_player_id?: number | null;
};

/** Da id Cardmarket / TCGplayer al blueprint CardTrader, per un'espansione. */
export type BlueprintIndex = {
  cardmarket: Record<string, number>;
  tcgplayer: Record<string, number>;
};

export type CardtraderProduct = {
  id: number;
  quantity: number;
  price?: { cents: number; currency: string } | null;
  graded?: boolean;
  properties_hash?: Record<string, unknown> | null;
  user?: { country_code?: string | null; can_sell_via_hub?: boolean; user_type?: string | null } | null;
};

/** Un'inserzione come la vede l'app: niente dati personali del venditore. */
export type CardtraderListing = {
  id: number;
  price: number;
  currency: string;
  condition: string;
  /** Codice lingua dell'app (IT, EN…), null se CardTrader non lo dice. */
  language: Language | null;
  reverse: boolean;
  firstEdition: boolean;
  quantity: number;
  country: string | null;
  /** Spedita da CardTrader Zero (un solo pacco con altri acquisti). */
  zero: boolean;
  professional: boolean;
};

const LANGUAGE_FROM_CARDTRADER: Record<string, Language> = {
  it: 'IT',
  en: 'EN',
  fr: 'FR',
  de: 'DE',
  es: 'ES',
  pt: 'PT',
  jp: 'JA',
  ja: 'JA',
  zh: 'ZH',
  'zh-cn': 'ZH',
  'zh-tw': 'ZH',
};

// "HeartGold & SoulSilver" e "HeartGold SoulSilver" sono lo stesso set: si
// tolgono accenti, punteggiatura e congiunzioni.
export function normalizeSetName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word && word !== 'and')
    .join(' ');
}

/**
 * Espansioni CardTrader che possono contenere le carte del set TCGdex, dalla
 * più probabile: stesso nome, poi un nome che contiene l'altro a parole intere
 * ("EX Ruby & Sapphire" ⊃ "Ruby & Sapphire", "Brilliant Stars" ⊂ "Brilliant
 * Stars Trainer Gallery"). È solo un elenco di candidati: la carta giusta si
 * conferma poi con l'id Cardmarket del blueprint.
 */
export function candidateExpansions(
  setName: string,
  expansions: CardtraderExpansion[],
  max = 10,
): CardtraderExpansion[] {
  const target = ` ${normalizeSetName(setName)} `;
  if (target.trim().length === 0) return [];
  const scored = expansions.flatMap((expansion) => {
    const name = ` ${normalizeSetName(expansion.name)} `;
    if (name.trim().length === 0) return [];
    const score = name === target ? 3 : name.includes(target) ? 2 : target.includes(name) ? 1 : 0;
    return score > 0 ? [{ expansion, score, extra: Math.abs(name.length - target.length) }] : [];
  });
  return scored
    .sort((a, b) => b.score - a.score || a.extra - b.extra)
    .slice(0, max)
    .map(({ expansion }) => expansion);
}

export function indexBlueprints(blueprints: CardtraderBlueprint[]): BlueprintIndex {
  const index: BlueprintIndex = { cardmarket: {}, tcgplayer: {} };
  for (const blueprint of blueprints) {
    for (const id of blueprint.card_market_ids ?? []) index.cardmarket[id] ??= blueprint.id;
    if (blueprint.tcg_player_id) index.tcgplayer[blueprint.tcg_player_id] ??= blueprint.id;
  }
  return index;
}

export function findBlueprint(
  index: BlueprintIndex,
  ids: { cardmarket: number | null; tcgplayer: number | null },
): number | null {
  return (
    (ids.cardmarket !== null ? index.cardmarket[ids.cardmarket] : undefined) ??
    (ids.tcgplayer !== null ? index.tcgplayer[ids.tcgplayer] : undefined) ??
    null
  );
}

/**
 * Inserzioni confrontabili, dalla più economica. Fuori le gradate (il prezzo
 * è del voto, non della condizione), firmate e alterate, e quelle senza prezzo.
 */
export function toListings(products: CardtraderProduct[]): CardtraderListing[] {
  return products
    .flatMap((product): CardtraderListing[] => {
      const props = product.properties_hash ?? {};
      if (product.graded || props.signed === true || props.altered === true) return [];
      if (!product.price || !(product.price.cents > 0) || !(product.quantity > 0)) return [];
      const language = typeof props.pokemon_language === 'string' ? props.pokemon_language : '';
      return [
        {
          id: product.id,
          price: product.price.cents / 100,
          currency: product.price.currency,
          condition: typeof props.condition === 'string' ? props.condition : 'Near Mint',
          language: LANGUAGE_FROM_CARDTRADER[language.toLowerCase()] ?? null,
          reverse: props.pokemon_reverse === true,
          firstEdition: props.first_edition === true,
          quantity: product.quantity,
          country: product.user?.country_code ?? null,
          zero: product.user?.can_sell_via_hub === true,
          professional: product.user?.user_type === 'professional',
        },
      ];
    })
    .sort((a, b) => a.price - b.price);
}

/** Lingua e variante come per gli altri mercati; la condizione la filtra l'app. */
export function filterListings(
  listings: CardtraderListing[],
  { language, variant }: PriceFilters,
): CardtraderListing[] {
  return listings.filter((listing) => {
    if (language && listing.language !== language) return false;
    if (variant === 'reverse') return listing.reverse;
    if (variant === 'firstEdition') return listing.firstEdition;
    // Normale e holo sono la stampa della carta, non dell'inserzione: si
    // escludono solo le reverse.
    if (variant === 'normal' || variant === 'holo') return !listing.reverse;
    return true;
  });
}
