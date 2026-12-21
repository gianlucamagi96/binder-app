import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { GradingCompany } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { gradingFields } from '../graded/grading';
import { TcgdexService } from '../catalog/tcgdex.service';
import { EXCLUDED_CARD_MESSAGE } from '../catalog/excluded-cards';
import { OwnedCardsService } from '../collection/owned-cards.service';
import { CreateBinderDto } from './dto/create-binder.dto';
import { UpdateSlotDto } from './dto/update-slot.dto';

/** Una tasca indicata come numero di pagina (da 1) e posizione nella griglia (da 0). */
export type SlotPosition = { pageNumber: number; position: number };

export type PlaceCardOptions = {
  /** Pagina e posizione esplicite; con la sola pagina, la prima tasca vuota di quella pagina. */
  pageNumber?: number;
  position?: number;
  quantity?: number;
  condition?: string | null;
  language?: string | null;
  variant?: string | null;
};

const SLOT_CONTENT_FIELDS = [
  'tcgdexCardId',
  'quantity',
  'condition',
  'language',
  'variant',
  'gradingCompany',
  'grade',
  'certNumber',
] as const;

const EMPTY_SLOT_CONTENT = {
  tcgdexCardId: null,
  quantity: 0,
  condition: null,
  language: null,
  variant: null,
  gradingCompany: null,
  grade: null,
  certNumber: null,
};

/** Rifiuta l'operazione se la tasca non contiene la carta attesa. */
function expectCardAt(actual: string | null, at: SlotPosition, expected: string) {
  if (actual === expected) return;
  throw new ConflictException(
    actual
      ? `La tasca ${at.position + 1} di pagina ${at.pageNumber} contiene "${actual}", non "${expected}"`
      : `La tasca ${at.position + 1} di pagina ${at.pageNumber} è vuota`,
  );
}

@Injectable()
export class BindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tcgdexService: TcgdexService,
    private readonly ownedCards: OwnedCardsService,
  ) {}

  async create(userId: string, dto: CreateBinderDto) {
    if (dto.type === 'GAME' && !dto.tcgGameCode) {
      throw new BadRequestException('tcgGameCode è richiesto per i binder di tipo GAME');
    }
    if (dto.type === 'EXPANSION' && (!dto.expansionIds || dto.expansionIds.length === 0)) {
      throw new BadRequestException('Seleziona almeno una espansione');
    }
    if (dto.type === 'ARTIST' && !dto.artistName?.trim()) {
      throw new BadRequestException('Seleziona un artista');
    }

    const artistName = dto.artistName?.trim();
    const artistCards =
      dto.type === 'ARTIST' ? await this.tcgdexService.getIllustratorCards(artistName!) : null;
    if (dto.type === 'ARTIST' && !artistCards) {
      throw new BadRequestException('Artista non trovato');
    }

    const binder = await this.prisma.binder.create({
      data: {
        userId,
        name: dto.name,
        type: dto.type,
        tcgGameCode: dto.type === 'GAME' ? dto.tcgGameCode : null,
        artistName: dto.type === 'ARTIST' ? artistName : null,
        rows: dto.rows,
        cols: dto.cols,
        coverStyle: dto.coverStyle,
      },
    });

    // Le carte già in "Le mie carte" nascono possedute.
    const owned =
      dto.type === 'EXPANSION' || dto.type === 'ARTIST'
        ? await this.ownedCards.ownedIdSet(userId)
        : new Set<string>();

    if (dto.type === 'EXPANSION') {
      await this.prisma.binderExpansion.createMany({
        data: dto.expansionIds!.map((expansionId) => ({
          binderId: binder.id,
          tcgdexExpansionId: expansionId,
        })),
      });
      await this.generateExpansionChecklist(
        binder.id,
        dto.expansionIds!,
        dto.rows,
        dto.cols,
        owned,
      );
    } else if (dto.type === 'ARTIST') {
      await this.generateChecklist(binder.id, artistCards!, dto.rows, dto.cols, owned);
    } else {
      const page = await this.prisma.binderPage.create({
        data: { binderId: binder.id, pageNumber: 1 },
      });
      const slotCount = dto.rows * dto.cols;
      await this.prisma.binderSlot.createMany({
        data: Array.from({ length: slotCount }, (_, position) => ({
          pageId: page.id,
          position,
        })),
      });
    }

    return this.findOne(userId, binder.id, 1);
  }

  // Una sola chiamata TCGdex per espansione (tramite getExpansionSummary,
  // già cachata): il set.get() restituisce già l'elenco completo delle
  // carte, quindi non serve interrogare TCGdex una volta per carta per
  // costruire il checklist. Le espansioni vengono lette in sequenza (non in
  // parallelo) per restare "gentili" con l'API anche quando un binder
  // collega più set contemporaneamente.
  private async generateExpansionChecklist(
    binderId: string,
    expansionIds: string[],
    rows: number,
    cols: number,
    owned: ReadonlySet<string>,
  ) {
    const perPage = rows * cols;
    const slotsBuffer: {
      pageId: string;
      position: number;
      tcgdexCardId: string;
      quantity: number;
    }[] = [];

    let pageNumber = 1;
    let currentPageId: string | null = null;
    let position = 0;

    for (const expansionId of expansionIds) {
      const summary = await this.tcgdexService.getExpansionSummary(expansionId);
      if (!summary) {
        continue; // espansione non trovata su TCGdex: la saltiamo senza far fallire l'intero binder
      }

      for (const card of summary.cards) {
        if (!currentPageId || position >= perPage) {
          const page = await this.prisma.binderPage.create({
            data: { binderId, pageNumber },
          });
          currentPageId = page.id;
          pageNumber += 1;
          position = 0;
        }
        slotsBuffer.push({
          pageId: currentPageId,
          position,
          tcgdexCardId: card.id,
          quantity: owned.has(card.id) ? 1 : 0,
        });
        position += 1;
      }
    }

    if (slotsBuffer.length > 0) {
      await this.prisma.binderSlot.createMany({ data: slotsBuffer });
    }
  }

  private async generateChecklist(
    binderId: string,
    cardIds: string[],
    rows: number,
    cols: number,
    owned: ReadonlySet<string>,
  ) {
    const perPage = rows * cols;
    const slotsBuffer: {
      pageId: string;
      position: number;
      tcgdexCardId: string;
      quantity: number;
    }[] = [];

    let pageNumber = 1;
    let currentPageId: string | null = null;
    let position = 0;

    for (const cardId of cardIds) {
      if (!currentPageId || position >= perPage) {
        const page = await this.prisma.binderPage.create({
          data: { binderId, pageNumber },
        });
        currentPageId = page.id;
        pageNumber += 1;
        position = 0;
      }
      slotsBuffer.push({
        pageId: currentPageId,
        position,
        tcgdexCardId: cardId,
        quantity: owned.has(cardId) ? 1 : 0,
      });
      position += 1;
    }

    if (slotsBuffer.length === 0) {
      const page = await this.prisma.binderPage.create({
        data: { binderId, pageNumber: 1 },
      });
      await this.prisma.binderSlot.createMany({
        data: Array.from({ length: perPage }, (_, slotPosition) => ({
          pageId: page.id,
          position: slotPosition,
        })),
      });
      return;
    }

    await this.prisma.binderSlot.createMany({ data: slotsBuffer });
  }

  async findAll(userId: string) {
    const binders = await this.prisma.binder.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        expansions: true,
        pages: { include: { slots: true } },
      },
    });

    return Promise.all(binders.map((binder) => this.toListItem(binder)));
  }

  private async toListItem(binder: {
    id: string;
    name: string;
    type: string;
    tcgGameCode: string | null;
    rows: number;
    cols: number;
    coverStyle: string | null;
    createdAt: Date;
    expansions: { tcgdexExpansionId: string }[];
    pages: { slots: { quantity: number; tcgdexCardId: string | null }[] }[];
  }) {
    const allSlots = binder.pages.flatMap((p) => p.slots);
    const totalSlots = allSlots.length;
    const ownedSlots = allSlots.filter((s) => s.quantity >= 1).length;
    const completion =
      (binder.type === 'EXPANSION' || binder.type === 'ARTIST') && totalSlots > 0
        ? ownedSlots / totalSlots
        : null;

    let coverImage: string | null = null;
    let coverLogo: string | null = null;

    // Copertina: la prima carta posseduta (o il logo dell'espansione).
    if (binder.type === 'EXPANSION' || binder.type === 'ARTIST' || binder.type === 'COLLECTION') {
      const ownedWithCard = allSlots.find((s) => s.quantity >= 1 && s.tcgdexCardId);
      if (ownedWithCard?.tcgdexCardId) {
        const card = await this.tcgdexService.getCardDetail(ownedWithCard.tcgdexCardId);
        coverImage = card?.image ?? null;
      }
      if (!coverImage && binder.expansions[0]) {
        const summary = await this.tcgdexService.getExpansionSummary(
          binder.expansions[0].tcgdexExpansionId,
        );
        coverLogo = summary?.logo ?? null;
      }
    }

    return {
      id: binder.id,
      name: binder.name,
      type: binder.type,
      tcgGameCode: binder.tcgGameCode,
      rows: binder.rows,
      cols: binder.cols,
      coverStyle: binder.coverStyle,
      createdAt: binder.createdAt,
      totalPages: binder.pages.length,
      completion,
      cover: { image: coverImage, logo: coverLogo },
    };
  }

  async findOne(userId: string, binderId: string, pageParam?: number) {
    const binder = await this.prisma.binder.findFirst({
      where: { id: binderId, userId },
      include: { expansions: true },
    });
    if (!binder) {
      throw new NotFoundException('Binder non trovato');
    }

    const totalPages = await this.prisma.binderPage.count({
      where: { binderId },
    });
    const pageNumber = Math.min(Math.max(pageParam ?? 1, 1), Math.max(totalPages, 1));

    const page = await this.prisma.binderPage.findFirst({
      where: { binderId, pageNumber },
      include: { slots: { orderBy: { position: 'asc' } } },
    });

    const slots = await Promise.all(
      (page?.slots ?? []).map(async (slot) => ({
        id: slot.id,
        position: slot.position,
        tcgdexCardId: slot.tcgdexCardId,
        quantity: slot.quantity,
        condition: slot.condition,
        language: slot.language,
        variant: slot.variant,
        gradingCompany: slot.gradingCompany,
        grade: slot.grade,
        certNumber: slot.certNumber,
        card: slot.tcgdexCardId
          ? await this.tcgdexService.getCardDetail(slot.tcgdexCardId)
          : null,
      })),
    );

    return {
      id: binder.id,
      name: binder.name,
      type: binder.type,
      tcgGameCode: binder.tcgGameCode,
      rows: binder.rows,
      cols: binder.cols,
      coverStyle: binder.coverStyle,
      createdAt: binder.createdAt,
      expansionIds: binder.expansions.map((e) => e.tcgdexExpansionId),
      totalPages,
      page: { pageNumber, slots },
    };
  }

  async addPage(userId: string, binderId: string) {
    const binder = await this.prisma.binder.findFirst({
      where: { id: binderId, userId },
    });
    if (!binder) {
      throw new NotFoundException('Binder non trovato');
    }

    const lastPage = await this.prisma.binderPage.findFirst({
      where: { binderId },
      orderBy: { pageNumber: 'desc' },
    });
    const nextPageNumber = (lastPage?.pageNumber ?? 0) + 1;

    const page = await this.prisma.binderPage.create({
      data: { binderId, pageNumber: nextPageNumber },
    });

    const slotCount = binder.rows * binder.cols;
    await this.prisma.binderSlot.createMany({
      data: Array.from({ length: slotCount }, (_, position) => ({
        pageId: page.id,
        position,
      })),
    });

    return this.findOne(userId, binderId, nextPageNumber);
  }

  async updateSlot(
    userId: string,
    binderId: string,
    slotId: string,
    dto: UpdateSlotDto,
  ) {
    const binder = await this.prisma.binder.findFirst({
      where: { id: binderId, userId },
    });
    if (!binder) {
      throw new NotFoundException('Binder non trovato');
    }

    const slot = await this.prisma.binderSlot.findFirst({
      where: { id: slotId, page: { binderId } },
    });
    if (!slot) {
      throw new NotFoundException('Slot non trovato');
    }

    const data: {
      tcgdexCardId?: string | null;
      quantity?: number;
      condition?: string | null;
      language?: string | null;
      variant?: string | null;
      gradingCompany?: GradingCompany | null;
      grade?: string | null;
      certNumber?: string | null;
    } = {};

    if (dto.tcgdexCardId && (await this.tcgdexService.isExcludedCard(dto.tcgdexCardId))) {
      throw new BadRequestException(EXCLUDED_CARD_MESSAGE);
    }
    if (dto.tcgdexCardId !== undefined) {
      data.tcgdexCardId = dto.tcgdexCardId;
      if (dto.tcgdexCardId === null) {
        // Svuotare lo slot azzera automaticamente quantità e condizione:
        // non ha senso "possedere 3 copie" di una busta vuota.
        data.quantity = 0;
        data.condition = null;
        data.language = null;
        data.variant = null;
        data.gradingCompany = null;
        data.grade = null;
        data.certNumber = null;
      }
    }
    if (dto.quantity !== undefined) {
      data.quantity = dto.quantity;
    }
    if (dto.condition !== undefined) {
      data.condition = dto.condition;
    }
    if (dto.language !== undefined) {
      data.language = dto.language;
    }
    if (dto.variant !== undefined) {
      data.variant = dto.variant;
    }
    if (dto.gradingCompany !== undefined || dto.grade !== undefined || dto.certNumber !== undefined) {
      Object.assign(data, gradingFields(slot, dto));
    }

    // Lo stato posseduta/mancante è unico per carta (vedi OwnedCardsService):
    // una carta messa in una tasca senza dire quante copie prende quello di
    // "Le mie carte"; un cambio esplicito vale per tutti i binder.
    const cardId = data.tcgdexCardId === undefined ? slot.tcgdexCardId : data.tcgdexCardId;
    const placed = cardId !== null && cardId !== slot.tcgdexCardId;
    if (cardId && placed && dto.quantity === undefined && binder.type !== 'COLLECTION') {
      const owned = (await this.ownedCards.ownedIdSet(userId)).has(cardId);
      data.quantity = owned ? Math.max(slot.quantity, 1) : 0;
    }

    const updated = await this.prisma.binderSlot.update({
      where: { id: slotId },
      data,
    });

    const nowOwned = updated.quantity >= 1;
    const changed = placed ? dto.quantity !== undefined : nowOwned !== slot.quantity >= 1;
    if (updated.tcgdexCardId && changed) {
      await this.ownedCards.syncFromBinder(userId, updated.tcgdexCardId, nowOwned, binder.type);
    }
    // Una carta tolta da "Le mie carte" non è più posseduta, neanche altrove.
    const removedFromCollection =
      binder.type === 'COLLECTION' && slot.tcgdexCardId && slot.quantity >= 1 &&
      updated.tcgdexCardId !== slot.tcgdexCardId;
    if (removedFromCollection) {
      await this.ownedCards.syncFromBinder(userId, slot.tcgdexCardId!, false, binder.type);
    }

    return {
      id: updated.id,
      position: updated.position,
      tcgdexCardId: updated.tcgdexCardId,
      quantity: updated.quantity,
      condition: updated.condition,
      language: updated.language,
      variant: updated.variant,
      gradingCompany: updated.gradingCompany,
      grade: updated.grade,
      certNumber: updated.certNumber,
      card: updated.tcgdexCardId
        ? await this.tcgdexService.getCardDetail(updated.tcgdexCardId)
        : null,
    };
  }

  /**
   * Mette una carta in un binder. Senza posizione: se la carta ha già una
   * tasca (es. il checklist di un'espansione) aggiorna quella, altrimenti usa
   * la prima tasca vuota, aggiungendo una pagina se il binder è pieno. Con una
   * posizione, la tasca deve essere vuota o contenere già la stessa carta.
   */
  async placeCard(userId: string, binderId: string, cardId: string, options: PlaceCardOptions = {}) {
    const binder = await this.ownBinder(userId, binderId);
    if (!(await this.tcgdexService.getCardDetail(cardId))) {
      throw new NotFoundException(`Carta "${cardId}" non trovata nel catalogo`);
    }
    const attributes = {
      quantity: Math.max(1, options.quantity ?? 1),
      ...(options.condition !== undefined && { condition: options.condition }),
      ...(options.language !== undefined && { language: options.language }),
      ...(options.variant !== undefined && { variant: options.variant }),
    };

    let target: {
      id: string;
      tcgdexCardId: string | null;
      quantity: number;
      position: number;
      pageNumber: number;
    };
    let mode: 'position' | 'checklist' | 'empty' | 'new_page';

    if (options.pageNumber !== undefined && options.position !== undefined) {
      const at = { pageNumber: options.pageNumber, position: options.position };
      const { slot } = await this.slotAt(userId, binderId, at);
      if (slot.tcgdexCardId && slot.tcgdexCardId !== cardId) {
        throw new ConflictException(
          `La tasca ${options.position + 1} di pagina ${options.pageNumber} contiene già "${slot.tcgdexCardId}": scegli una tasca vuota o sposta prima quella carta`,
        );
      }
      target = { ...slot, pageNumber: options.pageNumber };
      mode = 'position';
    } else {
      const pageFilter = options.pageNumber !== undefined ? { pageNumber: options.pageNumber } : {};
      if (options.pageNumber !== undefined) {
        // Verifica che la pagina esista, per un errore chiaro.
        await this.slotAt(userId, binderId, { pageNumber: options.pageNumber, position: 0 });
      }
      const existing =
        options.pageNumber === undefined
          ? await this.prisma.binderSlot.findFirst({
              where: { tcgdexCardId: cardId, page: { binderId } },
              orderBy: [{ page: { pageNumber: 'asc' } }, { position: 'asc' }],
              include: { page: { select: { pageNumber: true } } },
            })
          : null;
      const empty =
        existing ??
        (await this.prisma.binderSlot.findFirst({
          where: { tcgdexCardId: null, page: { binderId, ...pageFilter } },
          orderBy: [{ page: { pageNumber: 'asc' } }, { position: 'asc' }],
          include: { page: { select: { pageNumber: true } } },
        }));
      if (empty) {
        target = { ...empty, pageNumber: empty.page.pageNumber };
        mode = existing ? 'checklist' : 'empty';
      } else if (options.pageNumber !== undefined) {
        throw new ConflictException(`La pagina ${options.pageNumber} non ha tasche vuote`);
      } else {
        const added = await this.addPage(userId, binderId);
        const first = added.page.slots[0];
        target = { ...first, pageNumber: added.page.pageNumber };
        mode = 'new_page';
      }
    }

    const quantity =
      mode === 'checklist' ? Math.max(target.quantity, attributes.quantity) : attributes.quantity;
    const slot = await this.updateSlot(userId, binder.id, target.id, {
      ...attributes,
      tcgdexCardId: cardId,
      quantity,
    });
    return { slot, pageNumber: target.pageNumber, mode };
  }

  /**
   * Sposta il contenuto di una tasca in un'altra dello stesso binder. Se la
   * tasca di arrivo è occupata serve `swap`: le due carte si scambiano. Il
   * possesso non cambia, quindi non serve sincronizzare "Le mie carte".
   */
  async moveCard(userId: string, binderId: string, from: SlotPosition, to: SlotPosition, swap = false) {
    const { slot: source } = await this.slotAt(userId, binderId, from);
    const { slot: target } = await this.slotAt(userId, binderId, to);
    if (source.id === target.id) {
      throw new BadRequestException('Partenza e arrivo sono la stessa tasca');
    }
    if (!source.tcgdexCardId) {
      throw new BadRequestException(
        `La tasca ${from.position + 1} di pagina ${from.pageNumber} è vuota: non c'è niente da spostare`,
      );
    }
    if (target.tcgdexCardId && !swap) {
      throw new ConflictException(
        `La tasca ${to.position + 1} di pagina ${to.pageNumber} contiene già "${target.tcgdexCardId}": per scambiare le due carte usa swap`,
      );
    }
    const content = (slot: typeof source) =>
      Object.fromEntries(SLOT_CONTENT_FIELDS.map((field) => [field, slot[field]]));
    await this.prisma.$transaction([
      this.prisma.binderSlot.update({ where: { id: target.id }, data: content(source) }),
      this.prisma.binderSlot.update({
        where: { id: source.id },
        data: target.tcgdexCardId ? content(target) : EMPTY_SLOT_CONTENT,
      }),
    ]);
    return { moved: source.tcgdexCardId, swappedWith: target.tcgdexCardId };
  }

  /** Svuota una tasca, verificando che contenga proprio la carta indicata. */
  async clearCard(userId: string, binderId: string, at: SlotPosition, expectedCardId: string) {
    const { binder, slot } = await this.slotAt(userId, binderId, at);
    expectCardAt(slot.tcgdexCardId, at, expectedCardId);
    await this.updateSlot(userId, binder.id, slot.id, { tcgdexCardId: null });
    return { binderType: binder.type };
  }

  /**
   * Cambia quantità e attributi della carta di una tasca, verificando che sia
   * proprio quella indicata. Quantità 0 la segna come mancante in tutti i
   * binder, come nell'app.
   */
  async updateCardAt(
    userId: string,
    binderId: string,
    at: SlotPosition,
    expectedCardId: string,
    changes: Pick<UpdateSlotDto, 'quantity' | 'condition' | 'language' | 'variant'>,
  ) {
    const { binder, slot } = await this.slotAt(userId, binderId, at);
    expectCardAt(slot.tcgdexCardId, at, expectedCardId);
    const previous = {
      quantity: slot.quantity,
      condition: slot.condition,
      language: slot.language,
      variant: slot.variant,
    };
    const updated = await this.updateSlot(userId, binder.id, slot.id, changes);
    return { binderType: binder.type, previous, slot: updated };
  }

  /** Le carte mancanti (quantità 0) di un binder checklist, in ordine di tasca. */
  async missingCards(userId: string, binderId: string) {
    const binder = await this.ownBinder(userId, binderId);
    if (binder.type !== 'EXPANSION' && binder.type !== 'ARTIST') {
      throw new BadRequestException(
        'Le carte mancanti si calcolano solo sui binder checklist (espansione o artista)',
      );
    }
    const where = { page: { binderId }, tcgdexCardId: { not: null } };
    const [slots, total] = await Promise.all([
      this.prisma.binderSlot.findMany({
        where: { ...where, quantity: 0 },
        select: { tcgdexCardId: true, position: true, page: { select: { pageNumber: true } } },
        orderBy: [{ page: { pageNumber: 'asc' } }, { position: 'asc' }],
      }),
      this.prisma.binderSlot.count({ where }),
    ]);
    return {
      binder,
      total,
      missing: slots.map((slot) => ({
        cardId: slot.tcgdexCardId!,
        pageNumber: slot.page.pageNumber,
        position: slot.position,
      })),
    };
  }

  /**
   * Le copie possedute (quantità ≥ 1) nei binder dell'utente: di tutte le
   * carte, o solo di quelle indicate. In ordine di binder, pagina e tasca.
   */
  async ownedCopies(userId: string, cardIds?: string[]) {
    const slots = await this.prisma.binderSlot.findMany({
      where: {
        quantity: { gte: 1 },
        tcgdexCardId: cardIds ? { in: cardIds } : { not: null },
        page: { binder: { userId } },
      },
      select: {
        tcgdexCardId: true,
        position: true,
        quantity: true,
        condition: true,
        language: true,
        variant: true,
        gradingCompany: true,
        grade: true,
        page: {
          select: { pageNumber: true, binder: { select: { id: true, name: true, type: true } } },
        },
      },
      orderBy: [
        { page: { binder: { createdAt: 'asc' } } },
        { page: { pageNumber: 'asc' } },
        { position: 'asc' },
      ],
    });
    return slots.map(({ page, tcgdexCardId, ...slot }) => ({
      ...slot,
      cardId: tcgdexCardId!,
      pageNumber: page.pageNumber,
      binder: page.binder,
    }));
  }

  /** La tasca in una data posizione di un binder dell'utente. */
  async slotAt(userId: string, binderId: string, at: SlotPosition) {
    const binder = await this.ownBinder(userId, binderId);
    const perPage = binder.rows * binder.cols;
    if (at.position < 0 || at.position >= perPage) {
      throw new BadRequestException(`Le pagine di questo binder hanno ${perPage} tasche`);
    }
    const slot = await this.prisma.binderSlot.findFirst({
      where: { position: at.position, page: { binderId, pageNumber: at.pageNumber } },
    });
    if (!slot) {
      const pages = await this.prisma.binderPage.count({ where: { binderId } });
      throw new NotFoundException(`Pagina ${at.pageNumber} inesistente: il binder ha ${pages} pagine`);
    }
    return { binder, slot };
  }

  private async ownBinder(userId: string, binderId: string) {
    const binder = await this.prisma.binder.findFirst({ where: { id: binderId, userId } });
    if (!binder) {
      throw new NotFoundException('Binder non trovato');
    }
    return binder;
  }

  async remove(userId: string, binderId: string) {
    const binder = await this.prisma.binder.findFirst({
      where: { id: binderId, userId },
    });
    if (!binder) {
      throw new NotFoundException('Binder non trovato');
    }

    // Le relazioni Binder -> BinderExpansion/BinderPage -> BinderSlot sono
    // onDelete: Cascade nello schema, quindi un solo delete pulisce tutto.
    await this.prisma.binder.delete({ where: { id: binderId } });

    return { success: true };
  }
}
