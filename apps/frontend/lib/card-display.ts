/*
 * Helper di sola presentazione per le carte del catalogo. Lavorano sui dati
 * già ricevuti dal backend: non cambiano contratti né logiche di business.
 */
import type { BadgeTone } from "@/components/ui/Badge";

type CardRef = { id: string; set: { id: string } | null };

/**
 * Numero della carta nel set, ricavato dall'id TCGdex ("<set>-<numero>").
 * Restituisce null se l'id non ha questa forma.
 */
export function cardNumber(card: CardRef): string | null {
  const setId = card.set?.id;
  if (setId && card.id.startsWith(`${setId}-`)) {
    return card.id.slice(setId.length + 1) || null;
  }
  const dash = card.id.lastIndexOf("-");
  if (dash <= 0) return null;
  const suffix = card.id.slice(dash + 1);
  return /^[A-Za-z]{0,4}\d+[A-Za-z]{0,2}$/.test(suffix) ? suffix : null;
}

/** Confronto "naturale" tra numeri di carta (2 < 10, TG05 < TG12). */
export const compareCardNumbers = (a: string | null, b: string | null) =>
  (a ?? "").localeCompare(b ?? "", "it", { numeric: true, sensitivity: "base" });

export function hasRarity(rarity: string | null | undefined): rarity is string {
  return Boolean(rarity && rarity.trim() && rarity.toLowerCase() !== "none");
}

/**
 * Livello indicativo di una rarità, dal nome, per ordinare e colorare.
 * 0 comune · 1 non comune · 2 rara · 3 holo · 4 ultra · 5 illustrazione · 6 segreta.
 */
export function rarityRank(rarity: string | null | undefined): number {
  if (!hasRarity(rarity)) return -1;
  const r = rarity.toLowerCase();
  if (/(hyper|secret|gold|mega hyper|black white)/.test(r)) return 6;
  if (/(special illustration|illustration)/.test(r)) return 5;
  if (/(ultra|double|ace spec|shiny|radiant|amazing|full art|vmax|vstar|\bex\b|\bgx\b|\bv\b|legend|prime|star)/.test(r))
    return 4;
  if (/holo/.test(r)) return 3;
  if (/uncommon/.test(r)) return 1;
  if (/common/.test(r)) return 0;
  if (/rare/.test(r)) return 2;
  return 2;
}

export function rarityTone(rarity: string | null | undefined): BadgeTone {
  const rank = rarityRank(rarity);
  if (rank >= 4) return "ember";
  if (rank >= 2) return "accent";
  return "neutral";
}

const TCGDEX_IMAGE = /^(.*)\/(high|low)\.(webp|png|jpg)$/;
const POKEMONTCG_IMAGE = /^(https:\/\/images\.pokemontcg\.io\/.+?)(?:_hires)?\.png$/;
const SCRYDEX_IMAGE = /^(https:\/\/images\.scrydex\.com\/.+)\/(?:small|large)$/;
const LIMITLESS_IMAGE = /^(https:\/\/limitlesstcg\.[^?#]+_R_(?:JP|EN))_(?:SM|LG)\.png$/;

/**
 * Le immagini TCGdex esistono in due risoluzioni (low ≈ 245px, high ≈ 600px).
 * In griglia offriamo entrambe con srcset: il browser scarica la "low" sugli
 * schermi a densità 1 e la "high" sui retina, evitando di scaricare centinaia
 * di immagini grandi quando non serve.
 */
export function cardImageSources(url: string | null): { src: string; srcSet?: string } | null {
  if (!url) return null;
  const match = TCGDEX_IMAGE.exec(url);
  if (match) {
    const [, base, , ext] = match;
    return {
      src: `${base}/high.${ext}`,
      srcSet: `${base}/low.${ext} 245w, ${base}/high.${ext} 600w`,
    };
  }
  // Carte che TCGdex non illustra: il backend usa pokemontcg.io
  // ("<n>.png" 245px, "<n>_hires.png" 734px) o scrydex (".../small", ".../large").
  const ptcg = POKEMONTCG_IMAGE.exec(url);
  if (ptcg) {
    const [, base] = ptcg;
    return { src: `${base}_hires.png`, srcSet: `${base}.png 245w, ${base}_hires.png 734w` };
  }
  const scrydex = SCRYDEX_IMAGE.exec(url);
  if (scrydex) {
    const [, base] = scrydex;
    return { src: `${base}/large`, srcSet: `${base}/small 245w, ${base}/large 734w` };
  }
  // Scansioni di Limitless TCG (giapponesi e inglesi): "_SM" 274px, "_LG" 460px.
  const limitless = LIMITLESS_IMAGE.exec(url);
  if (limitless) {
    const [, base] = limitless;
    return { src: `${base}_LG.png`, srcSet: `${base}_SM.png 274w, ${base}_LG.png 460w` };
  }
  return { src: url };
}

