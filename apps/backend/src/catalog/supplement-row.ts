// Forma delle righe nei file *-supplement.data.ts generati dagli script
// scripts/generate-*-supplement.js e scripts/generate-zh-cn-catalog.js.
export type SupplementSetRow = {
  id: string;
  /** true: aggiunge carte a un'espansione TCGdex; false: espansione nuova. */
  extendsTcgdex: boolean;
  name: string;
  nameEn?: string;
  /** Data di uscita, vuota se la fonte non la pubblica. */
  releaseDate: string;
  /** Solo per l'ordine nell'elenco quando manca la data (non si mostra). */
  sortDate?: string;
  serie: { id: string; name: string };
  /** Espansione giapponese con le stesse carte (cinese semplificato): per il logo. */
  japaneseTwin?: string;
  /** Carte dell'elenco principale (il "/078" stampato), se diverso dal totale. */
  official?: number;
  /** Codice Limitless per le immagini "L<numero>". */
  limitless: string | null;
  /** Indirizzo a cui si aggiungono i percorsi delle immagini (sito ufficiale). */
  imageBase?: string;
  /**
   * Una riga per carta: numero, nome, nome inglese, immagine, rarità, PS, tipi
   * (separati da tab). Immagine: "L<numero>" = Limitless, "T<percorso>" =
   * stessa carta su TCGdex in inglese, altrimenti percorso dopo `imageBase`.
   */
  cards: string;
};
