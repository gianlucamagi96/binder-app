import { CONDITIONS, LANGUAGES, VARIANTS } from '../binders/card-attributes';

export const CSV_HEADERS = [
  'binder', 'card_id', 'name', 'set', 'number', 'quantity', 'condition', 'language', 'variant',
] as const;

export type ImportRow = {
  cardId: string;
  quantity: number;
  condition: string | null;
  language: string | null;
  variant: string | null;
};

export type RowError = { line: number; message: string };

// I fogli di calcolo eseguono come formula le celle che iniziano così.
const FORMULA_START = /^[=+\-@\t]/;

function escapeCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: (string | number)[][]): string {
  return [[...CSV_HEADERS], ...rows].map((r) => r.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

// Celle tra virgolette, separatore "," oppure ";" (Excel in italiano).
export function parseCsv(content: string): string[][] {
  const text = content.replace(/^﻿/, '');
  const header = text.split(/\r?\n/, 1)[0];
  const separator = header.includes(';') && !header.includes(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function pick<T extends string>(value: string, allowed: readonly T[]): T | null | undefined {
  if (!value) return null;
  return allowed.find((a) => a.toLowerCase() === value.toLowerCase());
}

// Righe valide ed errori per riga. Righe ripetute con la stessa carta e gli
// stessi attributi vengono sommate.
export function readImportRows(content: string): { rows: ImportRow[]; errors: RowError[] } {
  const [header, ...lines] = parseCsv(content);
  const columns = (header ?? []).map((h) => h.trim().toLowerCase());
  if (!columns.includes('card_id')) {
    return { rows: [], errors: [{ line: 1, message: 'Manca la colonna card_id' }] };
  }

  const merged = new Map<string, ImportRow>();
  const errors: RowError[] = [];
  lines.forEach((cells, index) => {
    if (cells.every((c) => !c.trim())) return;
    const line = index + 2;
    const get = (name: string) => (cells[columns.indexOf(name)] ?? '').trim();
    const cardId = get('card_id');
    const quantity = columns.includes('quantity') ? Number(get('quantity') || 1) : 1;
    const condition = pick(get('condition'), CONDITIONS);
    const language = pick(get('language'), LANGUAGES);
    const variant = pick(get('variant'), VARIANTS);
    const fail = (message: string) => errors.push({ line, message });

    if (!cardId) return fail('card_id vuoto');
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) {
      return fail('quantity non valida');
    }
    if (condition === undefined) return fail('condition non riconosciuta');
    if (language === undefined) return fail('language non riconosciuta');
    if (variant === undefined) return fail('variant non riconosciuta');

    const key = [cardId, condition, language, variant].join('|');
    const existing = merged.get(key);
    if (existing) existing.quantity += quantity;
    else merged.set(key, { cardId, quantity, condition, language, variant });
  });
  return { rows: [...merged.values()], errors };
}
