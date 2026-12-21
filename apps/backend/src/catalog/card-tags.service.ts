import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeText } from './card-search';
import { TcgdexService } from './tcgdex.service';

export const MAX_TAG_LENGTH = 40;
export const MAX_TAG_WORDS = 6;
export const MAX_TAGS_PER_CARD = 20;
export const MAX_TAGS_PER_USER = 5000;

export type PersonalTag = { tag: string; tagKey: string };
export type PersonalTagSummary = PersonalTag & { count: number };

/** Il tag normalizzato: minuscole, senza accenti né punteggiatura. */
export function personalTagKey(tag: string): string {
  return normalizeText(tag);
}

// Tag di ricerca personali: ogni utente vede e cerca solo i propri.
@Injectable()
export class CardTagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tcgdex: TcgdexService,
  ) {}

  /** I tag dell'utente con il numero di carte, per i suggerimenti. */
  async list(userId: string): Promise<PersonalTagSummary[]> {
    const rows = await this.prisma.cardTag.findMany({
      where: { userId },
      select: { tag: true, tagKey: true },
      orderBy: { createdAt: 'asc' },
    });
    const byKey = new Map<string, PersonalTagSummary>();
    for (const row of rows) {
      const entry = byKey.get(row.tagKey);
      if (entry) entry.count += 1;
      else byKey.set(row.tagKey, { tag: row.tag, tagKey: row.tagKey, count: 1 });
    }
    return [...byKey.values()].sort((a, b) => b.count - a.count || a.tagKey.localeCompare(b.tagKey));
  }

  async forCard(userId: string, cardId: string): Promise<PersonalTag[]> {
    return this.prisma.cardTag.findMany({
      where: { userId, cardId },
      select: { tag: true, tagKey: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async add(userId: string, cardId: string, rawTag: string): Promise<PersonalTag[]> {
    const tag = rawTag.trim().replace(/\s+/g, ' ');
    const tagKey = personalTagKey(tag);
    if (!tagKey) throw new BadRequestException('Il tag deve contenere lettere o numeri');
    if (tag.length > MAX_TAG_LENGTH) {
      throw new BadRequestException(`Il tag può avere al massimo ${MAX_TAG_LENGTH} caratteri`);
    }
    if (tagKey.split(' ').length > MAX_TAG_WORDS) {
      throw new BadRequestException(`Il tag può avere al massimo ${MAX_TAG_WORDS} parole`);
    }
    if (!(await this.tcgdex.getCardDetail(cardId))) throw new NotFoundException('Carta non trovata');

    const [onCard, total] = await Promise.all([
      this.prisma.cardTag.count({ where: { userId, cardId } }),
      this.prisma.cardTag.count({ where: { userId } }),
    ]);
    const existing = await this.prisma.cardTag.findUnique({
      where: { userId_cardId_tagKey: { userId, cardId, tagKey } },
    });
    if (!existing) {
      if (onCard >= MAX_TAGS_PER_CARD) {
        throw new BadRequestException(`Al massimo ${MAX_TAGS_PER_CARD} tag per carta`);
      }
      if (total >= MAX_TAGS_PER_USER) {
        throw new BadRequestException(`Hai raggiunto il limite di ${MAX_TAGS_PER_USER} tag`);
      }
      await this.prisma.cardTag.create({ data: { userId, cardId, tag, tagKey } });
    }
    return this.forCard(userId, cardId);
  }

  /** Toglie un tag dalla carta: lo si indica come scritto o normalizzato. */
  async remove(userId: string, cardId: string, tag: string): Promise<PersonalTag[]> {
    const tagKey = personalTagKey(tag);
    if (tagKey) await this.prisma.cardTag.deleteMany({ where: { userId, cardId, tagKey } });
    return this.forCard(userId, cardId);
  }

  /** Per la ricerca: tag normalizzato → id delle carte. */
  async searchMap(userId: string): Promise<Map<string, Set<string>>> {
    const rows = await this.prisma.cardTag.findMany({
      where: { userId },
      select: { cardId: true, tagKey: true },
    });
    const map = new Map<string, Set<string>>();
    for (const { cardId, tagKey } of rows) {
      const ids = map.get(tagKey);
      if (ids) ids.add(cardId);
      else map.set(tagKey, new Set([cardId]));
    }
    return map;
  }
}
