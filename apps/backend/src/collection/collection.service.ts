import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TcgdexService } from '../catalog/tcgdex.service';
import { parseCatalogId, qualifyCatalogId } from '../catalog/catalog-language';
import { MarketService } from '../pricing/market.service';
import { PrismaService } from '../prisma/prisma.service';
import { OwnedCardsService } from './owned-cards.service';
import { readImportRows, toCsv, type ImportRow, type RowError } from './csv';
import { planImport } from './import-plan';
import { GradedService } from '../graded/graded.service';
import {
  countableBinders,
  findDuplicates,
  summarizeBinder,
  type BinderInput,
  type GradedPrices,
} from './valuation';

const MAX_IMPORT_ROWS = 500;

const slotData = (row: ImportRow) => ({
  tcgdexCardId: row.cardId,
  quantity: row.quantity,
  condition: row.condition,
  language: row.language,
  variant: row.variant,
});

@Injectable()
export class CollectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly market: MarketService,
    private readonly tcgdex: TcgdexService,
    private readonly ownership: OwnedCardsService,
    private readonly graded: GradedService,
  ) {}

  async summary(userId: string) {
    const binders = countableBinders(await this.loadBinders(userId));
    const cards = await this.market.getCards(
      binders.flatMap((b) =>
        b.slots.flatMap((s) =>
          s.tcgdexCardId && (s.quantity > 0 || b.type === 'EXPANSION' || b.type === 'ARTIST')
            ? [s.tcgdexCardId]
            : [],
        ),
      ),
    );
    const graded = await this.gradedPrices(binders);
    const summaries = binders.map((b) => summarizeBinder(b, cards, graded));
    return {
      value: Math.round(summaries.reduce((t, b) => t + b.value, 0) * 100) / 100,
      copies: summaries.reduce((t, b) => t + b.copies, 0),
      unpriced: summaries.reduce((t, b) => t + b.unpriced, 0),
      graded: summaries.reduce((t, b) => t + (b.graded ?? 0), 0),
      gradedAtRawPrice: summaries.reduce((t, b) => t + (b.gradedAtRawPrice ?? 0), 0),
      binders: summaries,
    };
  }

  /**
   * Totali della collezione e completamento delle espansioni di cui si
   * possiede almeno una carta (carte di "Le mie carte" sul totale del set).
   * Niente prezzi: solo conteggi.
   */
  async stats(userId: string) {
    const binders = await this.loadBinders(userId);
    const counted = countableBinders(binders).map((b) => summarizeBinder(b, new Map()));
    const owned = [...(await this.ownership.ownedIdSet(userId))];

    const bySet = new Map<string, number>();
    for (const cardId of owned) {
      const { lang, id } = parseCatalogId(cardId);
      const dash = id.lastIndexOf('-');
      if (dash <= 0) continue;
      const setId = qualifyCatalogId(id.slice(0, dash), lang);
      bySet.set(setId, (bySet.get(setId) ?? 0) + 1);
    }

    const sets: { setId: string; name: string; owned: number; total: number | null; completion: number | null }[] = [];
    const entries = [...bySet];
    // Poche espansioni alla volta: i riepiloghi sono in cache, ma il primo giro va su TCGdex.
    for (let i = 0; i < entries.length; i += 5) {
      const batch = await Promise.all(
        entries.slice(i, i + 5).map(async ([setId, ownedInSet]) => {
          const summary = await this.tcgdex.getExpansionSummary(setId).catch(() => null);
          const total = summary?.cards.length || null;
          return {
            setId,
            name: summary?.name ?? setId,
            owned: ownedInSet,
            total,
            completion: total ? Math.min(1, Math.round((ownedInSet / total) * 1000) / 1000) : null,
          };
        }),
      );
      sets.push(...batch);
    }
    sets.sort((a, b) => (b.completion ?? -1) - (a.completion ?? -1) || b.owned - a.owned);

    const byType: Record<string, number> = {};
    for (const binder of binders) byType[binder.type] = (byType[binder.type] ?? 0) + 1;

    return {
      uniqueCards: owned.length,
      copies: counted.reduce((total, b) => total + b.copies, 0),
      binders: binders.length,
      bindersByType: byType,
      sets,
    };
  }

  async duplicates(userId: string) {
    const binders = countableBinders(await this.loadBinders(userId));
    return findDuplicates(binders, await this.ownedCards(binders), await this.gradedPrices(binders));
  }

  /** Prezzi delle gradate che contano nel valore (una per carta, nel suo binder). */
  private gradedPrices(binders: BinderInput[]): Promise<GradedPrices> {
    const slots = binders.flatMap((b) =>
      (b.countedSlots ?? b.slots).flatMap((s) =>
        s.tcgdexCardId && s.quantity >= 1 && s.gradingCompany && s.grade
          ? [{ tcgdexCardId: s.tcgdexCardId, gradingCompany: s.gradingCompany, grade: s.grade }]
          : [],
      ),
    );
    return slots.length > 0 ? this.graded.priceMap(slots) : Promise.resolve(new Map());
  }

  async exportCsv(userId: string): Promise<string> {
    const binders = await this.loadBinders(userId);
    const cards = await this.ownedCards(binders);
    return toCsv(
      binders.flatMap((binder) =>
        binder.slots.flatMap((s) => {
          if (!s.tcgdexCardId || s.quantity < 1) return [];
          const card = cards.get(s.tcgdexCardId);
          return [[
            binder.name, s.tcgdexCardId, card?.name ?? '', card?.setName ?? '',
            card?.localId ?? '', s.quantity, s.condition ?? '', s.language ?? '', s.variant ?? '',
          ]];
        }),
      ),
    );
  }

  async importCsv(userId: string, binderId: string, content: string) {
    const binder = await this.prisma.binder.findFirst({
      where: { id: binderId, userId },
      include: {
        pages: {
          orderBy: { pageNumber: 'asc' },
          include: { slots: { orderBy: { position: 'asc' } } },
        },
      },
    });
    if (!binder) throw new NotFoundException('Binder non trovato');

    const parsed = readImportRows(content);
    if (parsed.rows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(`Massimo ${MAX_IMPORT_ROWS} carte per importazione`);
    }

    // Si importano solo carte che esistono nel catalogo fisico.
    const known = await this.market.getCards(parsed.rows.map((r) => r.cardId));
    const rows: ImportRow[] = [];
    const errors: RowError[] = [...parsed.errors];
    const rejected: string[] = [];
    for (const row of parsed.rows) {
      if (!known.has(row.cardId) || (await this.tcgdex.isExcludedCard(row.cardId))) {
        rejected.push(row.cardId);
      } else rows.push(row);
    }

    const { updates, overflow } = planImport(binder.pages.flatMap((p) => p.slots), rows);
    const perPage = binder.rows * binder.cols;
    const lastPage = binder.pages.at(-1)?.pageNumber ?? 0;

    await this.prisma.$transaction(async (tx) => {
      for (const { slotId, row } of updates) {
        await tx.binderSlot.update({ where: { id: slotId }, data: slotData(row) });
      }
      for (let start = 0, n = 1; start < overflow.length; start += perPage, n += 1) {
        const chunk = overflow.slice(start, start + perPage);
        await tx.binderPage.create({
          data: {
            binderId,
            pageNumber: lastPage + n,
            slots: {
              create: Array.from({ length: perPage }, (_, position) => ({
                position,
                ...(chunk[position] ? slotData(chunk[position]) : {}),
              })),
            },
          },
        });
      }
    }, { timeout: 30_000 });
    // Le carte importate seguono lo stato unico di "Le mie carte".
    await this.ownership.reconcile(
      userId,
      binder.type === 'COLLECTION' ? {} : { binderId },
    );

    return {
      imported: updates.length + overflow.length,
      pagesAdded: Math.ceil(overflow.length / perPage),
      errors,
      rejected,
    };
  }

  private async loadBinders(userId: string): Promise<BinderInput[]> {
    const binders = await this.prisma.binder.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        pages: {
          orderBy: { pageNumber: 'asc' },
          include: { slots: { orderBy: { position: 'asc' } } },
        },
      },
    });
    return binders.map((b) => ({
      id: b.id,
      name: b.name,
      type: b.type,
      slots: b.pages.flatMap((p) => p.slots),
    }));
  }

  private ownedCards(binders: BinderInput[]) {
    return this.market.getCards(
      binders.flatMap((b) =>
        b.slots.flatMap((s) => (s.tcgdexCardId && s.quantity > 0 ? [s.tcgdexCardId] : [])),
      ),
    );
  }
}
