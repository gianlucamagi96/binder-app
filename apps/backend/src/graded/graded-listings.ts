import type { GradingCompany } from '@prisma/client';
import { matchesFilters, type PriceFilters } from '../pricing/attribute-filter';
import { matchesCardNumber, median, type CardIdentity } from '../pricing/listing-filter';
import type { EbayListing } from '../pricing/pricing.types';
import { COMPANIES, gradeRank, parseGradedTitle } from './grading';

export type GradedGroup = {
  company: GradingCompany;
  grade: string;
  count: number;
  median: number;
  low: number;
  high: number;
  /** Le più economiche, con link all'inserzione. */
  listings: EbayListing[];
};

const LISTINGS_SHOWN = 3;
// Come per le non gradate: prezzi lontanissimi dalla mediana del gruppo
// sono quasi sempre altri oggetti finiti nello stesso voto.
const MIN_MEDIAN_RATIO = 0.3;
const MAX_MEDIAN_RATIO = 3.5;
// Un voto più basso non costa il doppio di uno più alto ben rappresentato:
// sono quasi sempre errori di battitura nel titolo ("PSA 1" per "PSA 10").
const MAX_ABOVE_HIGHER_GRADE = 2;
const MIN_REFERENCE_LISTINGS = 3;

/** Inserzioni della carta divise per società e voto, dal voto più alto. */
export function summarizeGraded(
  listings: EbayListing[],
  card: CardIdentity,
  filters: PriceFilters = {},
): GradedGroup[] {
  const groups = new Map<string, { company: GradingCompany; grade: string; items: EbayListing[] }>();
  for (const listing of listings) {
    if (!(listing.price > 0) || !matchesCardNumber(listing.title, card)) continue;
    if (!matchesFilters(listing.title, filters)) continue;
    const parsed = parseGradedTitle(listing.title);
    if (!parsed) continue;
    const key = `${parsed.company}|${parsed.grade}`;
    const group = groups.get(key) ?? { ...parsed, items: [] };
    group.items.push(listing);
    groups.set(key, group);
  }

  const firstPass: (GradedGroup & { all: EbayListing[] })[] = [];
  for (const { company, grade, items } of groups.values()) {
    const sorted = items.sort((a, b) => a.price - b.price);
    const rough = median(sorted.map((l) => l.price));
    const group = toGroup(
      company,
      grade,
      sorted.filter((l) => l.price >= rough * MIN_MEDIAN_RATIO && l.price <= rough * MAX_MEDIAN_RATIO),
    );
    if (group) firstPass.push(group);
  }

  const result: (GradedGroup & { all: EbayListing[] })[] = [];
  for (const group of firstPass) {
    const references = firstPass.filter(
      (other) =>
        other.company === group.company &&
        other.count >= MIN_REFERENCE_LISTINGS &&
        gradeRank(other.grade) > gradeRank(group.grade),
    );
    if (references.length === 0) {
      result.push(group);
      continue;
    }
    const ceiling = Math.min(...references.map((r) => r.median)) * MAX_ABOVE_HIGHER_GRADE;
    const kept = toGroup(group.company, group.grade, group.all.filter((l) => l.price <= ceiling));
    if (kept) result.push(kept);
  }
  return result
    .map(({ all: _all, ...group }) => group)
    .sort(
      (a, b) =>
        COMPANIES.indexOf(a.company) - COMPANIES.indexOf(b.company) ||
        gradeRank(b.grade) - gradeRank(a.grade),
    );
}

/** Gruppo da inserzioni già ordinate per prezzo; `all` serve solo al secondo filtro. */
function toGroup(
  company: GradingCompany,
  grade: string,
  sorted: EbayListing[],
): (GradedGroup & { all: EbayListing[] }) | null {
  if (sorted.length === 0) return null;
  const prices = sorted.map((l) => l.price);
  return {
    company,
    grade,
    count: sorted.length,
    median: median(prices),
    low: prices[0],
    high: prices[prices.length - 1],
    listings: sorted.slice(0, LISTINGS_SHOWN),
    all: sorted,
  };
}

/** Prezzo di una gradata: lo stesso voto, se ci sono inserzioni. */
export function gradedPrice(
  groups: GradedGroup[],
  company: GradingCompany,
  grade: string,
): number | null {
  return groups.find((g) => g.company === company && g.grade === grade)?.median ?? null;
}
