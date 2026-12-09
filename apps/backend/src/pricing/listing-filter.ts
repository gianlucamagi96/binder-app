import { matchesFilters, type PriceFilters } from './attribute-filter';
import type { EbayActivePrices, EbayListing } from './pricing.types';

export type CardIdentity = {
  name: string;
  localId: string;
  officialCount: number | null;
  setName: string;
};

// Gradate, lotti, copie non originali e inserzioni "scegli la carta": i loro
// prezzi non dicono quanto vale la singola carta sciolta.
const EXCLUDED_TITLE =
  /\b(psa|bgs|cgc|sgc|gma|graad|aiggrading|grad(ed|ata|ato)|proxy|proxies|repli(ca|che)|custom|fan\s?art|fake|riproduzione|lot|lotto|lotti|bundle|playset|scegli|a scelta|choose|pick your|jumbo|oversized?|sticker|adesivo|metal|metallo|gold plated|placcat[ao])\b/i;

// Ristampe celebrative che riusano nome e numero dell'originale.
const REPRINT_TITLE = /\b(celebrations|gran festa|25th|25°|anniversar\w*|classic collection)\b/i;

// Prezzi troppo lontani dalla mediana sono quasi sempre altri oggetti.
const MIN_MEDIAN_RATIO = 0.35;
const MAX_MEDIAN_RATIO = 3;
const LISTINGS_SHOWN = 5;

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Numero come lo scrivono i venditori: "4/102", "025/198" oppure "TG12".
export function collectorNumber({ localId, officialCount }: CardIdentity): string {
  if (!/^\d+$/.test(localId) || !officialCount) return localId;
  return `${localId}/${String(officialCount).padStart(localId.length, '0')}`;
}

function numberPattern({ localId, officialCount }: CardIdentity): RegExp {
  if (/^\d+$/.test(localId) && officialCount) {
    return new RegExp(`(?<!\\d)0*${Number(localId)}\\s*/\\s*0*${officialCount}(?!\\d)`);
  }
  return new RegExp(`(?<![a-z0-9])${escapeRegex(localId)}(?![a-z0-9])`, 'i');
}

/** Stessa carta (numero ed edizione), senza guardare se è gradata o no. */
export function matchesCardNumber(title: string, card: CardIdentity): boolean {
  if (REPRINT_TITLE.test(title) && !REPRINT_TITLE.test(card.setName)) return false;
  return numberPattern(card).test(title);
}

export function matchesCard(title: string, card: CardIdentity): boolean {
  if (EXCLUDED_TITLE.test(title)) return false;
  return matchesCardNumber(title, card);
}

export function median(sorted: number[]): number {
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 100) / 100;
}

export function summarizeListings(
  listings: EbayListing[],
  card: CardIdentity,
  filters: PriceFilters = {},
): EbayActivePrices | null {
  const matching = listings
    .filter((l) => l.price > 0 && matchesCard(l.title, card) && matchesFilters(l.title, filters))
    .sort((a, b) => a.price - b.price);
  if (matching.length === 0) return null;

  const rough = median(matching.map((l) => l.price));
  const kept = matching.filter(
    (l) => l.price >= rough * MIN_MEDIAN_RATIO && l.price <= rough * MAX_MEDIAN_RATIO,
  );
  if (kept.length === 0) return null;

  const prices = kept.map((l) => l.price);
  return {
    count: kept.length,
    median: median(prices),
    low: prices[0],
    high: prices[prices.length - 1],
    listings: kept.slice(0, LISTINGS_SHOWN),
  };
}
