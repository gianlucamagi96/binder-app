import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { WishlistItem as WishlistItemRow } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TcgdexService } from '../catalog/tcgdex.service';
import { EXCLUDED_CARD_MESSAGE, isCardInSets } from '../catalog/excluded-cards';
import { MarketService, type MarketCard } from '../pricing/market.service';
import { OwnedCardsService } from '../collection/owned-cards.service';
import {
  AddWishlistItemDto,
  BulkAddWishlistItemsDto,
  CreateWishlistDto,
  ReorderWishlistDto,
  UpdateWishlistDto,
  UpdateWishlistItemDto,
  type WishlistPriorityValue,
} from './dto/wishlist.dto';

const PRIORITY_RANK: Record<WishlistPriorityValue, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** Valore di mercato in EUR (tendenza Cardmarket), come nel resto dell'app. */
export function marketPrice(card: MarketCard | undefined | null): number | null {
  if (!card) return null;
  return card.trend ?? card.trendFoil;
}

/** Liste da fiera: priorità, poi ordine manuale, poi le più recenti. */
export function compareMarketItems(
  a: Pick<WishlistItemRow, 'priority' | 'position' | 'createdAt'>,
  b: Pick<WishlistItemRow, 'priority' | 'position' | 'createdAt'>,
): number {
  return (
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    a.position - b.position ||
    b.createdAt.getTime() - a.createdAt.getTime()
  );
}

@Injectable()
export class WishlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tcgdexService: TcgdexService,
    private readonly market: MarketService,
    private readonly ownership: OwnedCardsService,
  ) {}

  async listWishlists(userId: string) {
    const wishlists = await this.prisma.wishlist.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      include: {
        items: {
          orderBy: { createdAt: 'desc' },
          take: 4,
        },
        _count: { select: { items: true } },
      },
    });
    const purchased = await this.prisma.wishlistItem.groupBy({
      by: ['wishlistId'],
      where: { wishlist: { userId }, purchasedAt: { not: null } },
      _count: { _all: true },
    });
    const purchasedBy = new Map(purchased.map((row) => [row.wishlistId, row._count._all]));

    return Promise.all(
      wishlists.map(async (wishlist) => ({
        id: wishlist.id,
        name: wishlist.name,
        type: wishlist.type,
        createdAt: wishlist.createdAt,
        updatedAt: wishlist.updatedAt,
        itemCount: wishlist._count.items,
        purchasedCount: purchasedBy.get(wishlist.id) ?? 0,
        coverImages: (
          await Promise.all(
            wishlist.items.map(async (item) => {
              const card = await this.tcgdexService.getCardDetail(item.tcgdexCardId);
              return card?.image ?? null;
            }),
          )
        ).filter((image): image is string => Boolean(image)),
      })),
    );
  }

  async createWishlist(userId: string, dto: CreateWishlistDto) {
    const wishlist = await this.prisma.wishlist.create({
      data: { userId, name: dto.name.trim(), type: dto.type ?? 'STANDARD' },
    });
    return {
      id: wishlist.id,
      name: wishlist.name,
      type: wishlist.type,
      createdAt: wishlist.createdAt,
      updatedAt: wishlist.updatedAt,
      itemCount: 0,
      purchasedCount: 0,
      coverImages: [] as string[],
    };
  }

  /** Con `prices: false` niente prezzi di mercato (marketPrice resta null). */
  async getWishlist(userId: string, wishlistId: string, { prices: withPrices = true } = {}) {
    const wishlist = await this.findOwnedWishlist(userId, wishlistId);
    const items = await this.prisma.wishlistItem.findMany({
      where: { wishlistId },
      orderBy: { createdAt: 'desc' },
    });
    if (wishlist.type === 'MARKET') items.sort(compareMarketItems);
    const prices = withPrices
      ? await this.market.getCards(items.map((item) => item.tcgdexCardId))
      : new Map<string, MarketCard>();

    return {
      id: wishlist.id,
      name: wishlist.name,
      type: wishlist.type,
      createdAt: wishlist.createdAt,
      updatedAt: wishlist.updatedAt,
      items: await Promise.all(
        items.map((item) => this.toEnrichedItem(item, prices.get(item.tcgdexCardId))),
      ),
    };
  }

  async updateWishlist(
    userId: string,
    wishlistId: string,
    dto: UpdateWishlistDto,
  ) {
    await this.findOwnedWishlist(userId, wishlistId);
    const wishlist = await this.prisma.wishlist.update({
      where: { id: wishlistId },
      data: { name: dto.name.trim() },
    });
    return {
      id: wishlist.id,
      name: wishlist.name,
      type: wishlist.type,
      createdAt: wishlist.createdAt,
      updatedAt: wishlist.updatedAt,
    };
  }

  async deleteWishlist(userId: string, wishlistId: string) {
    await this.findOwnedWishlist(userId, wishlistId);
    await this.prisma.wishlist.delete({ where: { id: wishlistId } });
    return { success: true };
  }

  // Idempotente sulla coppia (wishlistId, tcgdexCardId).
  async addItem(userId: string, wishlistId: string, dto: AddWishlistItemDto) {
    await this.findOwnedWishlist(userId, wishlistId);
    if (await this.tcgdexService.isExcludedCard(dto.tcgdexCardId)) {
      throw new BadRequestException(EXCLUDED_CARD_MESSAGE);
    }

    const item = await this.prisma.wishlistItem.upsert({
      where: {
        wishlistId_tcgdexCardId: {
          wishlistId,
          tcgdexCardId: dto.tcgdexCardId,
        },
      },
      create: {
        wishlistId,
        tcgdexCardId: dto.tcgdexCardId,
        note: dto.note ?? null,
        priority: dto.priority ?? 'MEDIUM',
        position: await this.nextPosition(wishlistId),
      },
      update: {
        note: dto.note !== undefined ? dto.note : undefined,
        priority: dto.priority,
      },
    });

    return this.toEnrichedItem(item, await this.market.getCard(item.tcgdexCardId));
  }

  /** Molte carte insieme (es. dallo scanner): già presenti ed escluse si saltano. */
  async addItems(userId: string, wishlistId: string, dto: BulkAddWishlistItemsDto) {
    await this.findOwnedWishlist(userId, wishlistId);
    const excludedSetIds = await this.tcgdexService.getExcludedSetIds();
    const cardIds = [...new Set(dto.tcgdexCardIds)];
    const allowed = cardIds.filter((cardId) => !isCardInSets(cardId, excludedSetIds));
    const start = await this.nextPosition(wishlistId);
    const result = allowed.length
      ? await this.prisma.wishlistItem.createMany({
          data: allowed.map((tcgdexCardId, index) => ({
            wishlistId,
            tcgdexCardId,
            position: start + index,
          })),
          skipDuplicates: true,
        })
      : { count: 0 };
    return {
      added: result.count,
      total: cardIds.length,
      excluded: cardIds.length - allowed.length,
    };
  }

  /**
   * Priorità e prezzo pagato. Con un prezzo la carta è "presa": nelle liste
   * da fiera diventa anche "Ce l'ho" in «Le mie carte» e in tutti i binder.
   * null annulla l'acquisto (il possesso resta: si toglie dal binder).
   */
  async updateItem(
    userId: string,
    wishlistId: string,
    itemId: string,
    dto: UpdateWishlistItemDto,
  ) {
    const wishlist = await this.findOwnedWishlist(userId, wishlistId);
    const item = await this.prisma.wishlistItem.findFirst({ where: { id: itemId, wishlistId } });
    if (!item) {
      throw new NotFoundException('Voce wishlist non trovata');
    }

    const buying = typeof dto.purchasePrice === 'number';
    if (dto.purchasePrice !== undefined && wishlist.type !== 'MARKET') {
      throw new BadRequestException('Il prezzo pagato si registra nelle liste da fiera');
    }
    // Prima il possesso: se non riesce, l'acquisto non resta a metà.
    if (buying) await this.ownership.markOwned(userId, item.tcgdexCardId);

    // Cambiando livello la carta va in fondo al nuovo, come se fosse appena aggiunta.
    const movesLevel = dto.priority !== undefined && dto.priority !== item.priority;
    const updated = await this.prisma.wishlistItem.update({
      where: { id: itemId },
      data: {
        priority: dto.priority,
        ...(movesLevel ? { position: await this.nextPosition(wishlistId) } : {}),
        ...(dto.purchasePrice === undefined
          ? {}
          : buying
            ? { purchasePrice: dto.purchasePrice, purchasedAt: item.purchasedAt ?? new Date() }
            : { purchasePrice: null, purchasedAt: null }),
      },
    });
    return this.toEnrichedItem(updated, await this.market.getCard(updated.tcgdexCardId));
  }

  /** Ordine manuale: le voci indicate prendono la posizione del loro indice. */
  async reorder(userId: string, wishlistId: string, dto: ReorderWishlistDto) {
    await this.findOwnedWishlist(userId, wishlistId);
    const ids = [...new Set(dto.itemIds)];
    const found = await this.prisma.wishlistItem.count({
      where: { wishlistId, id: { in: ids } },
    });
    if (found !== ids.length) {
      throw new BadRequestException('Alcune voci non appartengono a questa wishlist');
    }
    await this.prisma.$transaction(
      ids.map((id, position) =>
        this.prisma.wishlistItem.update({ where: { id }, data: { position } }),
      ),
    );
    return { success: true };
  }

  async removeItem(userId: string, wishlistId: string, itemId: string) {
    await this.findOwnedWishlist(userId, wishlistId);
    const item = await this.prisma.wishlistItem.findFirst({
      where: { id: itemId, wishlistId },
    });
    if (!item) {
      throw new NotFoundException('Voce wishlist non trovata');
    }
    await this.prisma.wishlistItem.delete({ where: { id: itemId } });
    return { success: true };
  }

  /** Toglie una carta da una wishlist, indicata con il suo id di catalogo. */
  async removeCard(userId: string, wishlistId: string, cardId: string) {
    await this.findOwnedWishlist(userId, wishlistId);
    const { count } = await this.prisma.wishlistItem.deleteMany({
      where: { wishlistId, tcgdexCardId: cardId },
    });
    if (count === 0) {
      throw new NotFoundException(`La carta "${cardId}" non è in questa wishlist`);
    }
    return { success: true };
  }

  async bulkFromBinder(
    userId: string,
    wishlistId: string,
    binderId: string,
  ) {
    await this.findOwnedWishlist(userId, wishlistId);

    const binder = await this.prisma.binder.findFirst({
      where: { id: binderId, userId },
      include: {
        pages: { include: { slots: true } },
      },
    });
    if (!binder) {
      throw new NotFoundException('Binder non trovato');
    }
    if (binder.type !== 'EXPANSION' && binder.type !== 'ARTIST') {
      throw new BadRequestException(
        'Il bulk wishlist è disponibile solo per binder checklist (espansione o artista)',
      );
    }

    const excludedSetIds = await this.tcgdexService.getExcludedSetIds();
    const missingCardIds = [
      ...new Set(
        binder.pages
          .flatMap((page) => page.slots)
          .filter((slot) => slot.tcgdexCardId && slot.quantity === 0)
          .map((slot) => slot.tcgdexCardId as string)
          .filter((cardId) => !isCardInSets(cardId, excludedSetIds)),
      ),
    ];

    if (missingCardIds.length === 0) {
      return { added: 0, total: 0 };
    }

    const result = await this.prisma.wishlistItem.createMany({
      data: missingCardIds.map((tcgdexCardId) => ({
        wishlistId,
        tcgdexCardId,
      })),
      skipDuplicates: true,
    });

    return { added: result.count, total: missingCardIds.length };
  }

  /** Restituisce la prima wishlist dell'utente, creandone una di default se serve. */
  async ensureDefaultWishlist(userId: string) {
    // Le liste da fiera hanno uno scopo preciso: la predefinita è una normale.
    const existing = await this.prisma.wishlist.findFirst({
      where: { userId, type: 'STANDARD' },
      orderBy: { createdAt: 'asc' },
    });
    if (existing) return existing;

    return this.prisma.wishlist.create({
      data: { userId, name: 'Wishlist' },
    });
  }

  private async findOwnedWishlist(userId: string, wishlistId: string) {
    const wishlist = await this.prisma.wishlist.findFirst({
      where: { id: wishlistId, userId },
    });
    if (!wishlist) {
      throw new NotFoundException('Wishlist non trovata');
    }
    return wishlist;
  }

  private async nextPosition(wishlistId: string): Promise<number> {
    const { _max } = await this.prisma.wishlistItem.aggregate({
      where: { wishlistId },
      _max: { position: true },
    });
    return (_max.position ?? -1) + 1;
  }

  private async toEnrichedItem(item: WishlistItemRow, market?: MarketCard | null) {
    return {
      id: item.id,
      wishlistId: item.wishlistId,
      tcgdexCardId: item.tcgdexCardId,
      note: item.note,
      priority: item.priority,
      position: item.position,
      purchasePrice: item.purchasePrice === null ? null : Number(item.purchasePrice),
      purchasedAt: item.purchasedAt,
      marketPrice: marketPrice(market),
      createdAt: item.createdAt,
      card: await this.tcgdexService.getCardDetail(item.tcgdexCardId),
    };
  }
}
