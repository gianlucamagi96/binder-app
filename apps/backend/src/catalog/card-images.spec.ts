import { cardImageUrl, fallbackCardImage } from './card-images';
import {
  JA_SERIES,
  LIMITLESS_JA,
  ZH_FROM_JA_LIMITLESS,
  ZH_FROM_JA_TCGDEX,
} from './asian-fallback-images.data';
import { ZH_TW_OFFICIAL_IMAGES } from './zh-tw-official-images.data';
import { CARDTRADER_IMAGES } from './cardtrader-images.data';
import { FALLBACK_CARD_IMAGES } from './fallback-images.data';

describe('cardImageUrl', () => {
  it('usa l’immagine di TCGdex quando c’è', () => {
    expect(
      cardImageUrl(
        'sv03.5-025',
        'https://assets.tcgdex.net/en/sv/sv03.5/025',
        'low',
      ),
    ).toBe('https://assets.tcgdex.net/en/sv/sv03.5/025/low.webp');
    expect(
      cardImageUrl(
        'ja:SV2a-025',
        'https://assets.tcgdex.net/ja/SV/SV2a/025',
        'high',
      ),
    ).toBe('https://assets.tcgdex.net/ja/SV/SV2a/025/high.webp');
  });

  it('usa la tabella anche quando TCGdex dichiara un’immagine che non esiste', () => {
    expect(
      cardImageUrl('30th-R', 'https://assets.tcgdex.net/en/me/30th/R', 'high'),
    ).toBe('https://images.scrydex.com/pokemon/me55-R/large');
  });

  it('ripiega su pokemontcg.io per le carte inglesi senza immagine', () => {
    expect(cardImageUrl('swsh4.5sv-SV001', undefined, 'low')).toBe(
      'https://images.pokemontcg.io/swsh45sv/SV001.png',
    );
    expect(cardImageUrl('swsh4.5sv-SV001', null, 'high')).toBe(
      'https://images.pokemontcg.io/swsh45sv/SV001_hires.png',
    );
  });

  it('ripiega sulle immagini scaricate da CardTrader, servite dal frontend', () => {
    const [key, numbers] =
      Object.entries(CARDTRADER_IMAGES).find(([k]) => k.startsWith('ja:')) ??
      [];
    expect(key).toBeDefined();
    const setId = key!.slice('ja:'.length);
    const localId = numbers!.split(' ')[0];
    expect(cardImageUrl(`ja:${setId}-${localId}`, null, 'low')).toBe(
      `/card-images/ja/${setId}/${localId}/low.webp`,
    );
    expect(fallbackCardImage(`ja:${setId}-${localId}`, 'high')).toBe(
      `/card-images/ja/${setId}/${localId}/high.webp`,
    );
    expect(cardImageUrl('tk-xy-w-1', null, 'low')).toBe(
      '/card-images/en/tk-xy-w/1/low.webp',
    );
  });

  it('le carte italiane senza scansione TCGdex usano PokiFrame, con la carta inglese come ripiego', () => {
    expect(cardImageUrl('it:sv03.5-025', 'https://assets.tcgdex.net/it/sv/sv03.5/025', 'low')).toBe(
      'https://assets.tcgdex.net/it/sv/sv03.5/025/low.webp',
    );
    const fallback = (url: string | null) =>
      decodeURIComponent(/#fallback=(.+)$/.exec(url ?? '')?.[1] ?? '');
    const base = cardImageUrl('it:base1-4', null, 'high');
    expect(base?.startsWith('https://cards.happread.com/it/base1-4.webp#fallback=')).toBe(true);
    expect(fallback(base)).toBe('https://assets.tcgdex.net/en/base/base1/4/high.webp');
    // Senza scansione inglese su TCGdex: le alternative delle carte inglesi.
    expect(fallback(cardImageUrl('it:swsh4.5sv-SV001', null, 'low'))).toBe(
      'https://images.pokemontcg.io/swsh45sv/SV001.png',
    );
    expect(fallback(cardImageUrl('it:tk-xy-w-1', null, 'low'))).toBe(
      '/card-images/en/tk-xy-w/1/low.webp',
    );
  });

  it('per scrydex la versione grande è /large', () => {
    const [id, small] =
      Object.entries(FALLBACK_CARD_IMAGES).find(([, url]) =>
        url.endsWith('/small'),
      ) ?? [];
    expect(id).toBeDefined();
    expect(fallbackCardImage(id!, 'low')).toBe(small);
    expect(fallbackCardImage(id!, 'high')).toBe(
      small!.replace(/\/small$/, '/large'),
    );
  });

  it('per le giapponesi ripiega su Limitless, numero senza zeri iniziali', () => {
    const [setId, numbers] = Object.entries(LIMITLESS_JA)[0];
    const localId = numbers.split(' ')[0];
    const codes: Record<string, string> = { 'SV-P': 'SVP', 'M-P': 'MP' };
    const code = codes[setId] ?? setId;
    const number = localId.replace(/^0+(?=\d)/, '');
    expect(cardImageUrl(`ja:${setId}-${localId}`, undefined, 'low')).toBe(
      `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpc/${code}/${code}_${number}_R_JP_SM.png`,
    );
    expect(cardImageUrl(`ja:${setId}-${localId}`, null, 'high')).toMatch(
      /_R_JP_LG\.png$/,
    );
  });

  it('per le cinesi tradizionali preferisce la scansione ufficiale taiwanese', () => {
    const [setId, entries] = Object.entries(ZH_TW_OFFICIAL_IMAGES)[0];
    const [localId, file] = entries.split(' ')[0].split(':');
    expect(cardImageUrl(`zh-tw:${setId}-${localId}`, null, 'high')).toBe(
      `https://asia.pokemon-card.com/tw/card-img/${file}`,
    );
    expect(cardImageUrl(`zh-cn:${setId}-${localId}`, null, 'high')).not.toContain(
      'asia.pokemon-card.com',
    );
  });

  it('per le altre cinesi usa l’immagine della stessa carta giapponese', () => {
    // Le tradizionali di queste liste hanno ormai tutte la scansione ufficiale:
    // la regola resta per gli id che non ce l'hanno (qui un id zh-cn).
    const [setId, numbers] = Object.entries(ZH_FROM_JA_TCGDEX)[0];
    const localId = numbers.split(' ')[0];
    expect(cardImageUrl(`zh-cn:${setId}-${localId}`, null, 'high')).toBe(
      `https://assets.tcgdex.net/ja/${JA_SERIES[setId]}/${setId}/${localId}/high.webp`,
    );
    const [limitlessSet, limitlessNumbers] = Object.entries(ZH_FROM_JA_LIMITLESS)[0];
    expect(
      cardImageUrl(`zh-cn:${limitlessSet}-${limitlessNumbers.split(' ')[0]}`, null, 'low'),
    ).toMatch(/^https:\/\/limitlesstcg\..+_R_JP_SM\.png$/);
  });

  it('senza immagine né alternativa restituisce null', () => {
    expect(cardImageUrl('ja:non-esiste-1', undefined, 'high')).toBeNull();
    expect(cardImageUrl('zh-tw:non-esiste-1', undefined, 'high')).toBeNull();
    expect(cardImageUrl('sconosciuta-1', null, 'low')).toBeNull();
  });

  it('per Limitless la versione grande è _LG', () => {
    const [id, small] =
      Object.entries(FALLBACK_CARD_IMAGES).find(([, url]) =>
        url.includes('limitlesstcg'),
      ) ?? [];
    expect(id).toBeDefined();
    expect(fallbackCardImage(id!, 'high')).toBe(
      small!.replace(/_SM\.png$/, '_LG.png'),
    );
  });

  it('la tabella contiene solo URL https di pokemontcg.io, scrydex o Limitless', () => {
    for (const url of Object.values(FALLBACK_CARD_IMAGES)) {
      expect(url).toMatch(
        /^https:\/\/(images\.(pokemontcg\.io\/.+\.png|scrydex\.com\/pokemon\/.+\/small)|limitlesstcg\.nyc3\.cdn\.digitaloceanspaces\.com\/tpci\/.+_R_EN_SM\.png)$/,
      );
    }
  });
});
