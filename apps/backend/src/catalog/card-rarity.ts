// Rarità delle carte nel catalogo. TCGdex a volte non la indica (assente o
// "None"), soprattutto per le carte giapponesi e cinesi oltre l'elenco
// principale (AR, SR, SAR, UR); rarity-fills.data.ts ne ha i simboli presi da
// altre fonti (vedi scripts/generate-rarity-fills.js). Nelle espansioni di
// TCGdex i simboli si mostrano con i nomi di TCGdex, come le altre carte
// dell'espansione: i filtri non hanno "AR" accanto a "Illustration rare".
import type { CatalogLanguage } from './catalog-language';
import { attributeRarity } from './card-attributes';
import { RARITY_FILLS } from './rarity-fills.data';

/** TCGdex usa a volte "None" al posto di una rarità assente. */
export function isMissingRarity(rarity: string | null | undefined): boolean {
  return !rarity || !rarity.trim() || rarity.trim().toLowerCase() === 'none';
}

const parsedFills = new Map<string, Map<string, string>>();

/** Rarità ricavata da un'altra fonte, se la carta ne ha una. */
export function filledRarity(lang: CatalogLanguage, setId: string, localId: string): string | undefined {
  const key = `${lang}\u0000${setId}`;
  let set = parsedFills.get(key);
  if (!set) {
    set = new Map();
    for (const line of (RARITY_FILLS[lang]?.[setId] ?? '').split('\n')) {
      const [id, rarity] = line.split('\t');
      if (id && rarity) set.set(id, rarity);
    }
    parsedFills.set(key, set);
  }
  return set.get(localId);
}

const NAMES: Record<string, string> = {
  C: 'Common',
  U: 'Uncommon',
  R: 'Rare',
  RR: 'Double rare',
  RRR: 'Triple Rare',
  AR: 'Illustration rare',
  SAR: 'Special illustration rare',
  SR: 'Ultra Rare',
  MA: 'Ultra Rare',
  CHR: 'Character Rare',
  CSR: 'Character Super Rare',
  MUR: 'Mega Hyper Rare',
  S: 'Shiny rare',
  SSR: 'Shiny Ultra Rare',
  TR: 'Rare Holo',
  BWR: 'Black White Rare',
  ACE: 'ACE SPEC Rare',
  プリズムスター: 'Rare Holo',
  ひかる: 'Rare Shining',
};

/** Era dell'espansione giapponese o cinese dal codice: decide il nome di UR e HR. */
function era(setId: string): 'SV' | 'SWSH' | 'SM' | 'M' | 'other' {
  if (/^SV/i.test(setId)) return 'SV';
  if (/^SM/i.test(setId)) return 'SM';
  if (/^S(\d|-P|[A-Z]{1,2}\d)/i.test(setId)) return 'SWSH';
  if (/^M(\d|-P|[A-Z])/.test(setId)) return 'M';
  return 'other';
}

/** Il nome TCGdex di un simbolo di rarità ("SAR" → "Special illustration rare"); i nomi restano. */
export function tcgdexRarityName(rarity: string, setId: string): string {
  const symbol = rarity.trim();
  if (symbol === 'UR') {
    const current = era(setId);
    return current === 'SV' ? 'Hyper rare' : current === 'M' ? 'Mega Hyper Rare' : 'Secret Rare';
  }
  if (symbol === 'HR') {
    const current = era(setId);
    return current === 'SM' || current === 'SWSH' ? 'Secret Rare' : 'Holo Rare';
  }
  return NAMES[symbol] ?? symbol;
}

/**
 * La rarità da mostrare: quella della fonte, altrimenti quella ricavata,
 * altrimenti (carte di TCGdex di cui il catalogo non l'ha caricata) quella
 * degli attributi di TCGdex. `tcgdexSet`: espansione di TCGdex, con i nomi.
 */
export function catalogRarity(card: {
  lang: CatalogLanguage;
  setId: string;
  localId: string;
  rarity?: string | null;
  tcgdexSet: boolean;
}): string {
  const own = isMissingRarity(card.rarity) ? '' : card.rarity!.trim();
  const value =
    own ||
    filledRarity(card.lang, card.setId, card.localId) ||
    (card.tcgdexSet ? attributeRarity(card.lang, card.setId, card.localId) : '');
  return value && card.tcgdexSet ? tcgdexRarityName(value, card.setId) : value;
}
