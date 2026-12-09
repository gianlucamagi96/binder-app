import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { GradingCompany, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { TcgdexService } from '../catalog/tcgdex.service';
import { EbayClient } from '../pricing/ebay.client';
import { MarketService } from '../pricing/market.service';
import { PricingService } from '../pricing/pricing.service';
import { searchQuery, type PriceFilters } from '../pricing/attribute-filter';
import { collectorNumber } from '../pricing/listing-filter';
import { RATE_LIMITS, RateLimitService } from '../rate-limit/rate-limit.service';
import { COMPANIES, OFFICIAL, gradeRank } from './grading';
import { gradedPrice, summarizeGraded, type GradedGroup } from './graded-listings';
import { PsaClient, type PsaCert } from './psa.client';

const PRICES_TTL_SECONDS = 60 * 60 * 12;
const DEGRADED_TTL_SECONDS = 60 * 5;
// Un certificato non cambia voto; la population sì, lentamente.
const CERT_FRESH_DAYS = 30;
const HISTORY_DAYS = 90;
const DASHBOARD_CARDS = 24;
const CONCURRENCY = 4;

export type CardGradedPrices = {
  cardId: string;
  status: 'ok' | 'empty' | 'unavailable';
  /** Tendenza Cardmarket della carta non gradata, per il premio di gradazione. */
  raw: number | null;
  groups: GradedGroup[];
  listingsCount: number;
  searchUrl: string;
  updatedAt: string;
};

const cents = (value: number) => Math.round(value * 100) / 100;
const dayUtc = (date = new Date()) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]);
      }
    }),
  );
  return results;
}

@Injectable()
export class GradedService {
  private readonly logger = new Logger(GradedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly tcgdex: TcgdexService,
    private readonly ebay: EbayClient,
    private readonly market: MarketService,
    private readonly pricing: PricingService,
    private readonly psa: PsaClient,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** Inserzioni eBay attive delle gradate di una carta, per società e voto. */
  async cardPrices(cardId: string): Promise<CardGradedPrices> {
    const cacheKey = `graded:prices:v2:${this.ebay.marketplace}:${cardId}`;
    const cached = await this.redis.getJSON<CardGradedPrices>(cacheKey);
    if (cached) return cached;

    const { identity, editionLanguage } = await this.pricing.listingIdentity(cardId);
    const filters: PriceFilters = editionLanguage ? { language: editionLanguage } : {};
    const base = `${identity.name} ${collectorNumber(identity)}`;
    const companies = '(PSA,BGS,Beckett,CGC,CCC,GRAAD)';
    const [listings, rawCard] = await Promise.all([
      this.ebay.searchActiveListings(`${searchQuery(base, filters)} ${companies}`, 2),
      this.market.getCard(cardId),
    ]);
    const groups = listings ? summarizeGraded(listings, identity, filters) : [];
    const result: CardGradedPrices = {
      cardId,
      status: listings === null ? 'unavailable' : groups.length > 0 ? 'ok' : 'empty',
      raw: rawCard ? (rawCard.trend ?? rawCard.trendFoil) : null,
      groups,
      listingsCount: groups.reduce((total, g) => total + g.count, 0),
      searchUrl: this.websiteSearchUrl(`${base} graded`),
      updatedAt: new Date().toISOString(),
    };
    await this.redis.setJSON(
      cacheKey,
      result,
      listings === null ? DEGRADED_TTL_SECONDS : PRICES_TTL_SECONDS,
    );
    if (groups.length > 0) await this.saveSnapshot(cardId, groups);
    return result;
  }

  /** Andamento giornaliero delle mediane, per società e voto. */
  async history(cardId: string, days = HISTORY_DAYS) {
    const since = dayUtc(new Date(Date.now() - days * 24 * 60 * 60 * 1000));
    const rows = await this.prisma.gradedPriceSnapshot.findMany({
      where: { tcgdexCardId: cardId, day: { gte: since } },
      orderBy: { day: 'asc' },
    });
    return rows.map((row) => ({
      company: row.company,
      grade: row.grade,
      day: row.day.toISOString().slice(0, 10),
      median: Number(row.median),
      count: row.count,
    }));
  }

  /** Scheda di una carta: prezzi gradati, andamento, population nota, se è seguita. */
  async cardOverview(userId: string, cardId: string) {
    await this.rateLimit.consume(RATE_LIMITS.graded, userId);
    const card = await this.tcgdex.getCardDetail(cardId);
    if (!card) throw new NotFoundException('Carta non trovata');
    const [prices, history, population, watch] = await Promise.all([
      this.cardPrices(cardId),
      this.history(cardId),
      this.cardPopulation(cardId),
      this.prisma.gradedWatch.findUnique({
        where: { userId_tcgdexCardId: { userId, tcgdexCardId: cardId } },
      }),
    ]);
    return {
      card,
      prices,
      history,
      population,
      watched: Boolean(watch),
      official: COMPANIES.map((company) => ({
        company,
        name: OFFICIAL[company].name,
        popUrl: OFFICIAL[company].popUrl,
      })),
    };
  }

  /** Population conosciuta dai certificati PSA letti e collegati a questa carta. */
  async cardPopulation(cardId: string) {
    const certs = await this.prisma.gradedCert.findMany({
      where: { tcgdexCardId: cardId },
      orderBy: { fetchedAt: 'desc' },
    });
    const latestByGrade = new Map<string, (typeof certs)[number]>();
    for (const cert of certs) {
      const key = `${cert.company}|${cert.grade ?? '?'}`;
      if (!latestByGrade.has(key)) latestByGrade.set(key, cert);
    }
    return [...latestByGrade.values()]
      .map((cert) => ({
        company: cert.company,
        grade: cert.grade,
        totalPopulation: cert.totalPopulation,
        populationHigher: cert.populationHigher,
        certNumber: cert.certNumber,
        fetchedAt: cert.fetchedAt.toISOString(),
      }))
      .sort((a, b) => gradeRank(b.grade ?? '0') - gradeRank(a.grade ?? '0'));
  }

  /**
   * Verifica di un certificato. PSA: API ufficiale (con cache, per la quota
   * giornaliera). Le altre società non hanno API pubbliche: si rimanda alla
   * loro pagina di verifica.
   */
  async lookupCert(userId: string, company: GradingCompany, rawCert: string) {
    const certNumber = rawCert.trim();
    const official = {
      certUrl: OFFICIAL[company].certUrl(certNumber),
      certPrefilled: OFFICIAL[company].certPrefilled,
      popUrl: OFFICIAL[company].popUrl,
      name: OFFICIAL[company].name,
    };
    if (company !== 'PSA') {
      return { company, certNumber, status: 'external' as const, official };
    }

    let stored = await this.prisma.gradedCert.findUnique({
      where: { company_certNumber: { company, certNumber } },
    });
    const fresh =
      stored && Date.now() - stored.fetchedAt.getTime() < CERT_FRESH_DAYS * 24 * 60 * 60 * 1000;
    if (!fresh) {
      if (!this.psa.configured) {
        if (!stored) return { company, certNumber, status: 'not_configured' as const, official };
      } else {
        await this.rateLimit.consume(RATE_LIMITS.psaCert, userId);
        const lookup = await this.psa.lookup(certNumber);
        if (lookup.status === 'ok') {
          stored = await this.saveCert(company, lookup.cert, lookup.raw, stored?.tcgdexCardId ?? null);
        } else if (!stored) {
          return { company, certNumber, status: lookup.status, official };
        }
      }
    }
    const cert = stored!;
    const details = cert.data as unknown as { cert?: PsaCert };
    const linked = cert.tcgdexCardId ? await this.tcgdex.getCardDetail(cert.tcgdexCardId) : null;
    return {
      company,
      certNumber,
      status: 'ok' as const,
      official,
      details: details.cert ?? null,
      grade: cert.grade,
      totalPopulation: cert.totalPopulation,
      populationHigher: cert.populationHigher,
      fetchedAt: cert.fetchedAt.toISOString(),
      card: linked,
      suggestions: linked ? [] : await this.suggestCards(details.cert ?? null),
    };
  }

  /** Collega un certificato già letto alla carta del catalogo scelta dall'utente. */
  async linkCert(company: GradingCompany, certNumber: string, cardId: string) {
    const cert = await this.prisma.gradedCert.findUnique({
      where: { company_certNumber: { company, certNumber: certNumber.trim() } },
    });
    if (!cert) throw new NotFoundException('Certificato non ancora verificato');
    const card = await this.tcgdex.getCardDetail(cardId);
    if (!card) throw new BadRequestException('Carta non trovata nel catalogo');
    await this.prisma.gradedCert.update({ where: { id: cert.id }, data: { tcgdexCardId: cardId } });
    return { success: true, card };
  }

  async listWatched(userId: string) {
    const rows = await this.prisma.gradedWatch.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => row.tcgdexCardId);
  }

  async watch(userId: string, cardId: string) {
    if (!(await this.tcgdex.getCardDetail(cardId))) throw new NotFoundException('Carta non trovata');
    await this.prisma.gradedWatch.upsert({
      where: { userId_tcgdexCardId: { userId, tcgdexCardId: cardId } },
      create: { userId, tcgdexCardId: cardId },
      update: {},
    });
    return { watched: true };
  }

  async unwatch(userId: string, cardId: string) {
    await this.prisma.gradedWatch.deleteMany({ where: { userId, tcgdexCardId: cardId } });
    return { watched: false };
  }

  /**
   * Prezzo di ogni gradata posseduta, per il valore della collezione. Chiave
   * "carta|società|voto"; manca se eBay non ha inserzioni di quel voto.
   */
  async priceMap(slots: { tcgdexCardId: string; gradingCompany: GradingCompany; grade: string }[]) {
    const cardIds = [...new Set(slots.map((s) => s.tcgdexCardId))];
    const prices = await mapLimited(cardIds, CONCURRENCY, (id) =>
      this.cardPrices(id).catch((error) => {
        this.logger.warn(`Prezzi gradati di ${id} non disponibili: ${String(error)}`);
        return null;
      }),
    );
    const byCard = new Map(cardIds.map((id, i) => [id, prices[i]]));
    const map = new Map<string, number>();
    for (const slot of slots) {
      const groups = byCard.get(slot.tcgdexCardId)?.groups ?? [];
      const price = gradedPrice(groups, slot.gradingCompany, slot.grade);
      if (price !== null) map.set(`${slot.tcgdexCardId}|${slot.gradingCompany}|${slot.grade}`, price);
    }
    return map;
  }

  /** Dashboard: le tue gradate, le carte seguite e le statistiche del loro mercato. */
  async dashboard(userId: string) {
    const [ownedSlots, watched] = await Promise.all([
      this.prisma.binderSlot.findMany({
        where: {
          page: { binder: { userId } },
          gradingCompany: { not: null },
          grade: { not: null },
          tcgdexCardId: { not: null },
          quantity: { gte: 1 },
        },
        include: { page: { include: { binder: { select: { id: true, name: true } } } } },
      }),
      this.listWatched(userId),
    ]);

    // Una gradata è un oggetto preciso: lo stesso certificato in più binder si
    // conta una volta. Senza certificato ogni tasca è una gradata a sé.
    const seen = new Set<string>();
    const owned = ownedSlots.filter((slot) => {
      const key = slot.certNumber ? `${slot.gradingCompany}|${slot.certNumber}` : slot.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const cardIds = [...new Set([...owned.map((s) => s.tcgdexCardId!), ...watched])].slice(
      0,
      DASHBOARD_CARDS,
    );
    const [prices, details, snapshots] = await Promise.all([
      mapLimited(cardIds, CONCURRENCY, (id) => this.cardPrices(id).catch(() => null)),
      mapLimited(cardIds, CONCURRENCY, (id) => this.tcgdex.getCardDetail(id)),
      this.prisma.gradedPriceSnapshot.findMany({
        where: {
          tcgdexCardId: { in: cardIds },
          day: { gte: dayUtc(new Date(Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000)) },
        },
        orderBy: { day: 'asc' },
      }),
    ]);
    const priceOf = new Map(cardIds.map((id, i) => [id, prices[i]]));
    const cardOf = new Map(cardIds.map((id, i) => [id, details[i]]));

    const ownedRows = owned.map((slot) => {
      const cardPrices = priceOf.get(slot.tcgdexCardId!);
      const price = cardPrices
        ? gradedPrice(cardPrices.groups, slot.gradingCompany!, slot.grade!)
        : null;
      return {
        slotId: slot.id,
        binderId: slot.page.binder.id,
        binderName: slot.page.binder.name,
        card: cardOf.get(slot.tcgdexCardId!) ?? null,
        cardId: slot.tcgdexCardId!,
        company: slot.gradingCompany!,
        grade: slot.grade!,
        certNumber: slot.certNumber,
        quantity: slot.quantity,
        price,
        raw: cardPrices?.raw ?? null,
      };
    });

    const ownedValue = ownedRows.reduce((t, r) => t + (r.price ?? r.raw ?? 0) * r.quantity, 0);
    const ownedRawValue = ownedRows.reduce((t, r) => t + (r.raw ?? 0) * r.quantity, 0);

    // Quota di mercato e premio del 10 per società, sulle carte considerate.
    const companies = COMPANIES.map((company) => {
      let listings = 0;
      const multipliers: number[] = [];
      for (const id of cardIds) {
        const p = priceOf.get(id);
        if (!p) continue;
        const groups = p.groups.filter((g) => g.company === company);
        listings += groups.reduce((t, g) => t + g.count, 0);
        const top = groups.find((g) => g.grade === '10');
        if (top && p.raw) multipliers.push(top.median / p.raw);
      }
      multipliers.sort((a, b) => a - b);
      return {
        company,
        listings,
        // Mediana di quante volte un 10 vale la carta non gradata.
        tenMultiplier: multipliers.length
          ? cents(multipliers[Math.floor(multipliers.length / 2)])
          : null,
        tenSamples: multipliers.length,
      };
    });

    const cards = cardIds.map((id) => {
      const p = priceOf.get(id);
      const best = COMPANIES.flatMap((company) => {
        const top = p?.groups.find((g) => g.company === company);
        return top ? [{ company, grade: top.grade, median: top.median, count: top.count }] : [];
      });
      const series = snapshots
        .filter((s) => s.tcgdexCardId === id && s.company === 'PSA' && s.grade === '10')
        .map((s) => ({ day: s.day.toISOString().slice(0, 10), median: Number(s.median) }));
      return {
        cardId: id,
        card: cardOf.get(id) ?? null,
        watched: watched.includes(id),
        owned: owned.some((s) => s.tcgdexCardId === id),
        status: p?.status ?? 'unavailable',
        raw: p?.raw ?? null,
        listingsCount: p?.listingsCount ?? 0,
        best,
        psa10Series: series,
      };
    });

    return {
      owned: {
        count: ownedRows.reduce((t, r) => t + r.quantity, 0),
        value: cents(ownedValue),
        rawValue: cents(ownedRawValue),
        unpriced: ownedRows.filter((r) => r.price === null).length,
        rows: ownedRows,
      },
      companies,
      cards,
      truncated: Math.max(0, new Set([...owned.map((s) => s.tcgdexCardId!), ...watched]).size - cardIds.length),
      psaConfigured: this.psa.configured,
    };
  }

  private async saveSnapshot(cardId: string, groups: GradedGroup[]) {
    const day = dayUtc();
    try {
      // L'istantanea del giorno rispecchia l'ultimo calcolo: via i voti spariti.
      await this.prisma.$transaction([
        this.prisma.gradedPriceSnapshot.deleteMany({
          where: {
            tcgdexCardId: cardId,
            day,
            NOT: { OR: groups.map((g) => ({ company: g.company, grade: g.grade })) },
          },
        }),
        ...groups.map((g) =>
          this.prisma.gradedPriceSnapshot.upsert({
            where: {
              tcgdexCardId_company_grade_day: { tcgdexCardId: cardId, company: g.company, grade: g.grade, day },
            },
            create: { tcgdexCardId: cardId, company: g.company, grade: g.grade, day, median: g.median, low: g.low, count: g.count },
            update: { median: g.median, low: g.low, count: g.count },
          }),
        ),
      ]);
    } catch (error) {
      this.logger.warn(`Istantanea gradate di ${cardId} non salvata: ${String(error)}`);
    }
  }

  private async saveCert(
    company: GradingCompany,
    cert: PsaCert,
    raw: unknown,
    tcgdexCardId: string | null,
  ) {
    const description = [cert.year, cert.brand, cert.subject, cert.cardNumber && `#${cert.cardNumber}`, cert.variety]
      .filter(Boolean)
      .join(' ');
    const data = { cert, raw } as unknown as Prisma.InputJsonValue;
    const fields = {
      grade: cert.grade,
      description: description || null,
      totalPopulation: cert.totalPopulation,
      populationHigher: cert.populationHigher,
      data,
      fetchedAt: new Date(),
    };
    return this.prisma.gradedCert.upsert({
      where: { company_certNumber: { company, certNumber: cert.certNumber } },
      create: { company, certNumber: cert.certNumber, tcgdexCardId, ...fields },
      update: fields,
    });
  }

  /** Carte del catalogo compatibili con soggetto e numero del certificato. */
  private async suggestCards(cert: PsaCert | null) {
    if (!cert?.subject) return [];
    // "CHARIZARD-HOLO", "PIKACHU/REV.FOIL": il nome è la prima parte.
    const name = cert.subject.split(/[-/]/)[0].replace(/\b(holo|rev\.?\s*foil|1st edition)\b/gi, '').trim();
    try {
      const found = await this.tcgdex.identifyCards(name, cert.cardNumber ?? '');
      return found.items.slice(0, 8);
    } catch {
      return [];
    }
  }

  private websiteSearchUrl(query: string): string {
    const domains: Record<string, string> = {
      EBAY_IT: 'www.ebay.it',
      EBAY_DE: 'www.ebay.de',
      EBAY_FR: 'www.ebay.fr',
      EBAY_ES: 'www.ebay.es',
      EBAY_GB: 'www.ebay.co.uk',
      EBAY_US: 'www.ebay.com',
    };
    const params = new URLSearchParams({ _nkw: query, _sacat: '183454' });
    return `https://${domains[this.ebay.marketplace] ?? domains.EBAY_IT}/sch/i.html?${params}`;
  }
}
