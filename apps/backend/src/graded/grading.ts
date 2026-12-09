import { BadRequestException } from '@nestjs/common';
import type { GradingCompany } from '@prisma/client';

export const COMPANIES = ['PSA', 'BGS', 'CGC', 'CCC', 'GRAAD'] as const satisfies readonly GradingCompany[];

/**
 * Voti come li salviamo. "10 BL" è il Black Label di Beckett, "10 PRI" il
 * Pristine di BGS e CGC; "A" è "solo autenticata", senza voto numerico.
 */
const HALVES = ['9.5', '9', '8.5', '8', '7.5', '7', '6.5', '6', '5.5', '5', '4.5', '4', '3.5', '3', '2.5', '2', '1.5', '1'];
export const GRADES_BY_COMPANY: Record<GradingCompany, readonly string[]> = {
  PSA: ['10', '9', '8.5', '8', '7.5', '7', '6.5', '6', '5.5', '5', '4.5', '4', '3.5', '3', '2.5', '2', '1.5', '1', 'A'],
  BGS: ['10 BL', '10 PRI', '10', ...HALVES, 'A'],
  CGC: ['10 PRI', '10', ...HALVES, 'A'],
  CCC: ['10', ...HALVES, 'A'],
  GRAAD: ['10', ...HALVES, 'A'],
};
export const ALL_GRADES = [...new Set(Object.values(GRADES_BY_COMPANY).flat())];

export const isValidGrade = (company: GradingCompany, grade: string) =>
  GRADES_BY_COMPANY[company].includes(grade);

/** Ordine dal voto più alto al più basso, per tabelle e grafici. */
export function gradeRank(grade: string): number {
  if (grade === '10 BL') return 10.3;
  if (grade === '10 PRI') return 10.2;
  if (grade === 'A') return 0;
  return Number(grade) || 0;
}

/**
 * Pagine ufficiali. Solo PSA accetta il numero nell'indirizzo: per le altre si
 * apre la pagina di verifica e il numero si incolla.
 */
export const OFFICIAL: Record<
  GradingCompany,
  { name: string; certUrl: (cert: string) => string; certPrefilled: boolean; popUrl: string }
> = {
  PSA: {
    name: 'PSA',
    certUrl: (cert) => `https://www.psacard.com/cert/${encodeURIComponent(cert)}/psa`,
    certPrefilled: true,
    popUrl: 'https://www.psacard.com/pop',
  },
  BGS: {
    name: 'Beckett (BGS)',
    certUrl: () => 'https://www.beckett.com/grading/card-lookup',
    certPrefilled: false,
    popUrl: 'https://www.beckett.com/grading/pop-report',
  },
  CGC: {
    name: 'CGC Cards',
    certUrl: () => 'https://www.cgccards.com/certlookup/',
    certPrefilled: false,
    popUrl: 'https://www.cgccards.com/population-report/',
  },
  CCC: {
    name: 'CCC Grading',
    certUrl: () => 'https://cccgrading.com/en/ccc-card-verification',
    certPrefilled: false,
    popUrl: 'https://cccgrading.com/en/population-report',
  },
  GRAAD: {
    name: 'GRAAD',
    certUrl: () => 'https://graad.eu/en/verify-cert/',
    certPrefilled: false,
    popUrl: 'https://graad.eu/en/plaza/card-register/',
  },
};

// Società e voto nel titolo di un'inserzione. Il voto può essere preceduto
// dalla dicitura ("PSA GEM MINT 10", "CGC Pristine 10") e attaccato ("PSA10").
const GRADE = String.raw`(10|[1-9](?:[.,]5)?)(?![\d.,])`;
const WORDS = String.raw`(?:gem\s*mint|gem\s*mt|mint\+?|nm[\s-]*mt\+?|near\s*mint|pristine|black\s*label|perfect|grade|voto)?\s*`;
const PATTERNS: Record<GradingCompany, RegExp> = {
  PSA: new RegExp(String.raw`\bpsa\s*${WORDS}${GRADE}`, 'i'),
  BGS: new RegExp(String.raw`\b(?:bgs|beckett)\s*${WORDS}${GRADE}`, 'i'),
  CGC: new RegExp(String.raw`\bcgc\s*${WORDS}${GRADE}`, 'i'),
  CCC: new RegExp(String.raw`\bccc\s*(?:grading\s*)?${WORDS}${GRADE}`, 'i'),
  GRAAD: new RegExp(String.raw`\bgraad\s*${WORDS}${GRADE}`, 'i'),
};
// Anche attaccate al voto: "PSA10", "BGS9.5".
const MENTIONS: Record<GradingCompany, RegExp> = {
  PSA: /\bpsa(?![a-z])/i,
  BGS: /\b(bgs|beckett)(?![a-z])/i,
  CGC: /\bcgc(?![a-z])/i,
  CCC: /\bccc(?![a-z])/i,
  GRAAD: /\bgraad(?![a-z])/i,
};

// Non sono una gradata in vendita: lotti, custodie vuote, pre-grading, repliche.
const NOT_A_SLAB =
  /\b(lot|lotto|lotti|bundle|scegli|a scelta|choose|pick|proxy|repli(ca|che)|custom|fake|empty|vuot[ao]|case only|solo (case|custodia)|slab only|pre-?grad\w*|ready (for|to) grade|pronta per|candidat\w*|potential|possibile|graded?\s*guard|sleeve|toploader)\b/i;

export type ParsedGrade = { company: GradingCompany; grade: string };

/** Società e voto dal titolo, o null se il titolo non è una sola gradata riconoscibile. */
export function parseGradedTitle(title: string): ParsedGrade | null {
  if (NOT_A_SLAB.test(title)) return null;
  const mentioned = COMPANIES.filter((company) => MENTIONS[company].test(title));
  if (mentioned.length !== 1) return null;
  const company = mentioned[0];
  const match = PATTERNS[company].exec(title);
  if (!match) return null;
  const value = match[1].replace(',', '.');
  let grade = value;
  if (value === '10' && company === 'BGS' && /black\s*label/i.test(title)) grade = '10 BL';
  else if (value === '10' && (company === 'BGS' || company === 'CGC') && /pristine/i.test(title)) {
    grade = '10 PRI';
  }
  return isValidGrade(company, grade) ? { company, grade } : null;
}

type GradingState = {
  gradingCompany: GradingCompany | null;
  grade: string | null;
  certNumber: string | null;
};

/**
 * Campi di gradazione di una tasca dopo una modifica: senza società non ci
 * sono voto e certificato; con la società serve un voto della sua scala.
 */
export function gradingFields(
  current: GradingState,
  change: { gradingCompany?: GradingCompany | null; grade?: string | null; certNumber?: string | null },
): GradingState {
  const company = change.gradingCompany !== undefined ? change.gradingCompany : current.gradingCompany;
  if (!company) return { gradingCompany: null, grade: null, certNumber: null };
  const grade = change.grade !== undefined ? change.grade : current.grade;
  if (!grade || !isValidGrade(company, grade)) {
    throw new BadRequestException(`Scegli un voto valido per ${OFFICIAL[company].name}`);
  }
  const cert = change.certNumber !== undefined ? change.certNumber : current.certNumber;
  return { gradingCompany: company, grade, certNumber: cert?.trim() || null };
}
