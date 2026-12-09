import type { FeaturedCard } from "@/lib/catalog";

export type GradingCompany = "PSA" | "BGS" | "CGC" | "CCC" | "GRAAD";

export const COMPANIES: GradingCompany[] = ["PSA", "BGS", "CGC", "CCC", "GRAAD"];

const HALVES = ["9.5", "9", "8.5", "8", "7.5", "7", "6.5", "6", "5.5", "5", "4.5", "4", "3.5", "3", "2.5", "2", "1.5", "1"];

/** Stesse scale del backend (src/graded/grading.ts). */
export const GRADES_BY_COMPANY: Record<GradingCompany, string[]> = {
  PSA: ["10", "9", "8.5", "8", "7.5", "7", "6.5", "6", "5.5", "5", "4.5", "4", "3.5", "3", "2.5", "2", "1.5", "1", "A"],
  BGS: ["10 BL", "10 PRI", "10", ...HALVES, "A"],
  CGC: ["10 PRI", "10", ...HALVES, "A"],
  CCC: ["10", ...HALVES, "A"],
  GRAAD: ["10", ...HALVES, "A"],
};

export const COMPANY_INFO: Record<
  GradingCompany,
  { name: string; short: string; certDigits: string; certPrefilled: boolean; certUrl: (cert: string) => string; popUrl: string }
> = {
  PSA: {
    name: "PSA",
    short: "PSA",
    certDigits: "di solito 8–10 cifre",
    certPrefilled: true,
    certUrl: (cert) => `https://www.psacard.com/cert/${encodeURIComponent(cert)}/psa`,
    popUrl: "https://www.psacard.com/pop",
  },
  BGS: {
    name: "Beckett (BGS)",
    short: "BGS",
    certDigits: "il numero di serie sull'etichetta",
    certPrefilled: false,
    certUrl: () => "https://www.beckett.com/grading/card-lookup",
    popUrl: "https://www.beckett.com/grading/pop-report",
  },
  CGC: {
    name: "CGC Cards",
    short: "CGC",
    certDigits: "il numero accanto al codice a barre",
    certPrefilled: false,
    certUrl: () => "https://www.cgccards.com/certlookup/",
    popUrl: "https://www.cgccards.com/population-report/",
  },
  CCC: {
    name: "CCC Grading",
    short: "CCC",
    certDigits: "9 cifre",
    certPrefilled: false,
    certUrl: () => "https://cccgrading.com/en/ccc-card-verification",
    popUrl: "https://cccgrading.com/en/population-report",
  },
  GRAAD: {
    name: "GRAAD",
    short: "GRAAD",
    certDigits: "8 cifre",
    certPrefilled: false,
    certUrl: () => "https://graad.eu/en/verify-cert/",
    popUrl: "https://graad.eu/en/plaza/card-register/",
  },
};

/** "10 BL" → "10 Black Label"; "10 PRI" → "10 Pristine"; "A" → "Autentica". */
export function gradeLabel(grade: string): string {
  if (grade === "10 BL") return "10 Black Label";
  if (grade === "10 PRI") return "10 Pristine";
  if (grade === "A") return "Autentica";
  return grade.replace(".", ",");
}

/** Etichetta corta per badge: "PSA 10", "BGS 9,5", "CGC 10 Pristine". */
export const gradedBadge = (company: GradingCompany, grade: string) =>
  `${COMPANY_INFO[company].short} ${gradeLabel(grade)}`;

export const CERT_PATTERN = /^[0-9A-Za-z-]{4,20}$/;

export type EbayListing = { title: string; price: number; url: string };

export type GradedGroup = {
  company: GradingCompany;
  grade: string;
  count: number;
  median: number;
  low: number;
  high: number;
  listings: EbayListing[];
};

export type CardGradedPrices = {
  cardId: string;
  status: "ok" | "empty" | "unavailable";
  raw: number | null;
  groups: GradedGroup[];
  listingsCount: number;
  searchUrl: string;
  updatedAt: string;
};

export type HistoryPoint = {
  company: GradingCompany;
  grade: string;
  day: string;
  median: number;
  count: number;
};

export type PopulationEntry = {
  company: GradingCompany;
  grade: string | null;
  totalPopulation: number | null;
  populationHigher: number | null;
  certNumber: string;
  fetchedAt: string;
};

export type CardGradedOverview = {
  card: FeaturedCard;
  prices: CardGradedPrices;
  history: HistoryPoint[];
  population: PopulationEntry[];
  watched: boolean;
  official: { company: GradingCompany; name: string; popUrl: string }[];
};

export type PsaCertDetails = {
  certNumber: string;
  specId: number | null;
  year: string | null;
  brand: string | null;
  subject: string | null;
  cardNumber: string | null;
  variety: string | null;
  category: string | null;
  grade: string | null;
  gradeDescription: string | null;
  labelType: string | null;
  totalPopulation: number | null;
  populationHigher: number | null;
};

type Official = { certUrl: string; certPrefilled: boolean; popUrl: string; name: string };

export type CertSuggestion = {
  id: string;
  name: string;
  image: string | null;
  set?: { id: string; name: string } | null;
  localId?: string;
};

export type CertLookup =
  | {
      company: GradingCompany;
      certNumber: string;
      status: "ok";
      official: Official;
      details: PsaCertDetails | null;
      grade: string | null;
      totalPopulation: number | null;
      populationHigher: number | null;
      fetchedAt: string;
      card: FeaturedCard | null;
      suggestions: CertSuggestion[];
    }
  | {
      company: GradingCompany;
      certNumber: string;
      status: "external" | "not_configured" | "not_found" | "unavailable";
      official: Official;
    };

export type DashboardCard = {
  cardId: string;
  card: FeaturedCard | null;
  watched: boolean;
  owned: boolean;
  status: "ok" | "empty" | "unavailable";
  raw: number | null;
  listingsCount: number;
  best: { company: GradingCompany; grade: string; median: number; count: number }[];
  psa10Series: { day: string; median: number }[];
};

export type GradedDashboard = {
  owned: {
    count: number;
    value: number;
    rawValue: number;
    unpriced: number;
    rows: {
      slotId: string;
      binderId: string;
      binderName: string;
      card: FeaturedCard | null;
      cardId: string;
      company: GradingCompany;
      grade: string;
      certNumber: string | null;
      quantity: number;
      price: number | null;
      raw: number | null;
    }[];
  };
  companies: {
    company: GradingCompany;
    listings: number;
    tenMultiplier: number | null;
    tenSamples: number;
  }[];
  cards: DashboardCard[];
  truncated: number;
  psaConfigured: boolean;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/graded/${path}`, init);
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
    throw new Error(typeof message === "string" ? message : "Richiesta non riuscita");
  }
  return res.json();
}

export const fetchGradedDashboard = () => request<GradedDashboard>("dashboard");

export const fetchCardGraded = (cardId: string) =>
  request<CardGradedOverview>(`cards/${encodeURIComponent(cardId)}`);

export const lookupCert = (company: GradingCompany, cert: string) =>
  request<CertLookup>(`certs/${company}/${encodeURIComponent(cert.trim())}`);

export const linkCertToCard = (company: GradingCompany, cert: string, tcgdexCardId: string) =>
  request<{ success: boolean; card: FeaturedCard }>(`certs/${company}/${encodeURIComponent(cert.trim())}/card`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tcgdexCardId }),
  });

export const setWatched = (cardId: string, watched: boolean) =>
  request<{ watched: boolean }>(`watch/${encodeURIComponent(cardId)}`, {
    method: watched ? "POST" : "DELETE",
  });
