import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { BinderType } from '@prisma/client';
import { CARD_LANGUAGE_OF_CATALOG, parseCatalogId } from '../catalog/catalog-language';
import { EXCLUDED_CARD_MESSAGE } from '../catalog/excluded-cards';
import { TcgdexService } from '../catalog/tcgdex.service';
import { PrismaService } from '../prisma/prisma.service';

// Binder personale delle carte segnate con "Ce l'ho": uno per utente, creato
// al primo uso con pagine 3×3 che si aggiungono quando è pieno.
export const COLLECTION_BINDER_NAME = 'Le mie carte';
const COLLECTION_ROWS = 3;
const COLLECTION_COLS = 3;

export type CardOwnership = {
  cardId: string;
  /** La carta è nel binder "Le mie carte". */
  owned: boolean;
  collection: { binderId: string; pageNumber: number } | null;
  /** Altri binder in cui la carta risulta posseduta. */
  elsewhere: { binderId: string; name: string; quantity: number; pageNumber: number }[];
};

@Injectable()
export class OwnedCardsService {
  private readonly logger = new Logger(OwnedCardsService.name);
  // Le modifiche di uno stesso utente vanno in fila: due "Ce l'ho" ravvicinati
  // non creano due binder e non si contendono lo stesso slot libero.
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tcgdex: TcgdexService,
  ) {}

  async ownedIds(userId: string): Promise<{ cardIds: string[] }> {
    const slots = await this.prisma.binderSlot.findMany({
      where: {
        tcgdexCardId: { not: null },
        quantity: { gte: 1 },
        page: { binder: { userId, type: 'COLLECTION' } },
      },
      select: { tcgdexCardId: true },
      distinct: ['tcgdexCardId'],
    });
    return { cardIds: slots.map((slot) => slot.tcgdexCardId!) };
  }

  async status(userId: string, cardId: string): Promise<CardOwnership> {
    const slots = await this.prisma.binderSlot.findMany({
      where: { tcgdexCardId: cardId, quantity: { gte: 1 }, page: { binder: { userId } } },
      select: {
        quantity: true,
        page: {
          select: { pageNumber: true, binder: { select: { id: true, name: true, type: true } } },
        },
      },
      orderBy: { page: { pageNumber: 'asc' } },
    });
    const inCollection = slots.find((slot) => slot.page.binder.type === 'COLLECTION');
    return {
      cardId,
      owned: Boolean(inCollection),
      collection: inCollection
        ? { binderId: inCollection.page.binder.id, pageNumber: inCollection.page.pageNumber }
        : null,
      elsewhere: slots
        .filter((slot) => slot.page.binder.type !== 'COLLECTION')
        .map((slot) => ({
          binderId: slot.page.binder.id,
          name: slot.page.binder.name,
          quantity: slot.quantity,
          pageNumber: slot.page.pageNumber,
        })),
    };
  }

  /** "Ce l'ho": mette la carta in "Le mie carte" e la segna posseduta in tutti i binder. */
  markOwned(userId: string, cardId: string): Promise<CardOwnership> {
    return this.serialize(userId, async () => {
      await this.assertKnownCard(cardId);
      await this.addToCollection(userId, cardId);
      await this.markInBinders(userId, cardId, true);
      return this.status(userId, cardId);
    });
  }

  /** "Non ce l'ho": toglie la carta da "Le mie carte" e la segna mancante in tutti i binder. */
  markNotOwned(userId: string, cardId: string): Promise<CardOwnership> {
    return this.serialize(userId, async () => {
      await this.removeFromCollection(userId, cardId);
      await this.markInBinders(userId, cardId, false);
      return this.status(userId, cardId);
    });
  }

  /**
   * Una carta segnata posseduta o mancante in un binder: lo stato vale
   * ovunque. "Posseduta" la mette in "Le mie carte", "mancante" la toglie; gli
   * altri binder con la stessa carta seguono. Dentro "Le mie carte" la tasca
   * resta com'è (mancante = grigia), cambiano solo gli altri binder.
   */
  syncFromBinder(
    userId: string,
    cardId: string,
    owned: boolean,
    binderType: BinderType,
  ): Promise<void> {
    return this.serialize(userId, async () => {
      if (binderType !== 'COLLECTION') {
        if (!owned) await this.removeFromCollection(userId, cardId);
        else if (!(await this.tcgdex.isExcludedCard(cardId))) {
          await this.addToCollection(userId, cardId);
        }
      }
      await this.markInBinders(userId, cardId, owned);
    });
  }

  /** Carte di "Le mie carte": una tasca nuova di un binder parte da qui. */
  async ownedIdSet(userId: string): Promise<Set<string>> {
    return new Set((await this.ownedIds(userId)).cardIds);
  }

  /**
   * Allinea i binder a "Le mie carte" quando lo stato arriva in blocco (un
   * import, o binder nati prima che lo stato fosse unico): una carta
   * posseduta in un binder entra in "Le mie carte", e una carta di "Le mie
   * carte" risulta posseduta in ogni binder. Vince sempre "posseduta": nessuna
   * carta viene tolta. Con binderId si parte solo dalle carte di quel binder.
   */
  reconcile(
    userId: string,
    options: { binderId?: string; dryRun?: boolean } = {},
  ): Promise<{ addedToCollection: number; slotsMarkedOwned: number }> {
    return this.serialize(userId, async () => {
      const inCollection = await this.ownedIdSet(userId);
      const ownedInBinders = await this.prisma.binderSlot.findMany({
        where: {
          tcgdexCardId: { not: null },
          quantity: { gte: 1 },
          page: {
            binder: { userId, type: { not: 'COLLECTION' } },
            ...(options.binderId ? { binderId: options.binderId } : {}),
          },
        },
        select: { tcgdexCardId: true },
        distinct: ['tcgdexCardId'],
      });
      const excluded = await Promise.all(
        ownedInBinders.map((slot) => this.tcgdex.isExcludedCard(slot.tcgdexCardId!)),
      );
      const toCollect = ownedInBinders
        .map((slot) => slot.tcgdexCardId!)
        .filter((cardId, i) => !inCollection.has(cardId) && !excluded[i]);
      const owned = [...inCollection, ...toCollect];

      const missingButOwned = {
        tcgdexCardId: { in: owned },
        quantity: { lt: 1 },
        page: { binder: { userId, type: { not: 'COLLECTION' as const } } },
        ...(options.binderId
          ? {
              OR: [
                { page: { binderId: options.binderId } },
                { tcgdexCardId: { in: toCollect } },
              ],
            }
          : {}),
      };

      if (options.dryRun) {
        const slotsMarkedOwned = await this.prisma.binderSlot.count({ where: missingButOwned });
        return { addedToCollection: toCollect.length, slotsMarkedOwned };
      }
      for (const cardId of toCollect) await this.addToCollection(userId, cardId);
      const { count } = await this.prisma.binderSlot.updateMany({
        where: missingButOwned,
        data: { quantity: 1 },
      });
      return { addedToCollection: toCollect.length, slotsMarkedOwned: count };
    });
  }

  private async addToCollection(userId: string, cardId: string) {
    const binderId = await this.ensureCollectionBinder(userId);

    const existing = await this.prisma.binderSlot.findFirst({
      where: { tcgdexCardId: cardId, page: { binderId } },
    });
    if (existing) {
      if (existing.quantity < 1) {
        await this.prisma.binderSlot.update({ where: { id: existing.id }, data: { quantity: 1 } });
      }
      return;
    }

    const slotId = (await this.firstEmptySlot(binderId)) ?? (await this.addPage(binderId));
    await this.prisma.binderSlot.update({
      where: { id: slotId },
      data: {
        tcgdexCardId: cardId,
        quantity: 1,
        // Una carta del catalogo giapponese o cinese è in quella lingua.
        language: CARD_LANGUAGE_OF_CATALOG[parseCatalogId(cardId).lang],
        condition: null,
        variant: null,
      },
    });
  }

  private async removeFromCollection(userId: string, cardId: string) {
    await this.prisma.binderSlot.updateMany({
      where: { tcgdexCardId: cardId, page: { binder: { userId, type: 'COLLECTION' } } },
      data: { tcgdexCardId: null, quantity: 0, condition: null, language: null, variant: null },
    });
  }

  // Gli altri binder seguono: posseduta = almeno una copia (le copie già
  // segnate restano), mancante = zero copie.
  private async markInBinders(userId: string, cardId: string, owned: boolean) {
    await this.prisma.binderSlot.updateMany({
      where: {
        tcgdexCardId: cardId,
        quantity: owned ? { lt: 1 } : { gte: 1 },
        page: { binder: { userId, type: { not: 'COLLECTION' } } },
      },
      data: { quantity: owned ? 1 : 0 },
    });
  }

  private async assertKnownCard(cardId: string) {
    if (await this.tcgdex.isExcludedCard(cardId)) {
      throw new BadRequestException(EXCLUDED_CARD_MESSAGE);
    }
    // Se TCGdex non risponde la carta si accetta lo stesso (l'id arriva dal
    // catalogo): si rifiuta solo una carta che TCGdex dice di non conoscere.
    const card = await this.tcgdex.getCardDetail(cardId).catch((error: unknown) => {
      this.logger.warn(`Verifica della carta ${cardId} non riuscita: ${String(error)}`);
      return undefined;
    });
    if (card === null) {
      throw new NotFoundException('Carta non trovata');
    }
  }

  private async ensureCollectionBinder(userId: string): Promise<string> {
    const existing = await this.prisma.binder.findFirst({
      where: { userId, type: 'COLLECTION' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (existing) return existing.id;

    return this.prisma.$transaction(async (tx) => {
      const binder = await tx.binder.create({
        data: {
          userId,
          name: COLLECTION_BINDER_NAME,
          type: 'COLLECTION',
          rows: COLLECTION_ROWS,
          cols: COLLECTION_COLS,
        },
      });
      const page = await tx.binderPage.create({ data: { binderId: binder.id, pageNumber: 1 } });
      await tx.binderSlot.createMany({
        data: Array.from({ length: COLLECTION_ROWS * COLLECTION_COLS }, (_, position) => ({
          pageId: page.id,
          position,
        })),
      });
      return binder.id;
    });
  }

  private async firstEmptySlot(binderId: string): Promise<string | null> {
    const slot = await this.prisma.binderSlot.findFirst({
      where: { tcgdexCardId: null, page: { binderId } },
      orderBy: [{ page: { pageNumber: 'asc' } }, { position: 'asc' }],
      select: { id: true },
    });
    return slot?.id ?? null;
  }

  // Binder pieno: una pagina nuova in fondo, restituisce il suo primo slot.
  private async addPage(binderId: string): Promise<string> {
    const binder = await this.prisma.binder.findUniqueOrThrow({
      where: { id: binderId },
      select: { rows: true, cols: true },
    });
    const last = await this.prisma.binderPage.findFirst({
      where: { binderId },
      orderBy: { pageNumber: 'desc' },
      select: { pageNumber: true },
    });
    const page = await this.prisma.binderPage.create({
      data: { binderId, pageNumber: (last?.pageNumber ?? 0) + 1 },
    });
    await this.prisma.binderSlot.createMany({
      data: Array.from({ length: binder.rows * binder.cols }, (_, position) => ({
        pageId: page.id,
        position,
      })),
    });
    const first = await this.prisma.binderSlot.findFirstOrThrow({
      where: { pageId: page.id, position: 0 },
      select: { id: true },
    });
    return first.id;
  }

  private serialize<T>(userId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(userId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(task);
    this.queues.set(userId, next);
    void next
      .catch(() => undefined)
      .finally(() => {
        if (this.queues.get(userId) === next) this.queues.delete(userId);
      });
    return next;
  }
}
