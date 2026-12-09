import { Injectable, Logger } from '@nestjs/common';

const API = 'https://api.psacard.com/publicapi';
const TIMEOUT_MS = 8000;

export type PsaCert = {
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

export type PsaLookup =
  | { status: 'ok'; cert: PsaCert; raw: unknown }
  | { status: 'not_found' | 'not_configured' | 'unavailable' };

type Raw = Record<string, unknown>;
const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : typeof value === 'number' ? String(value) : null;
const int = (value: unknown) => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** "GEM MT 10" → "10"; "NM-MT 8.5" → "8.5"; "AUTHENTIC" → "A". */
export function psaGrade(raw: string | null): string | null {
  if (!raw) return null;
  if (/authentic/i.test(raw)) return 'A';
  const match = /(10|[1-9](?:\.5)?)\s*$/.exec(raw.trim());
  return match ? match[1] : null;
}

export function toPsaCert(body: Raw): PsaCert | null {
  const cert = (body.PSACert ?? body.psaCert) as Raw | undefined;
  if (!cert || typeof cert !== 'object') return null;
  const certNumber = text(cert.CertNumber);
  if (!certNumber) return null;
  const gradeText = text(cert.CardGrade) ?? text(cert.GradeDescription);
  return {
    certNumber,
    specId: int(cert.SpecID),
    year: text(cert.Year),
    brand: text(cert.Brand),
    subject: text(cert.Subject),
    cardNumber: text(cert.CardNumber),
    variety: text(cert.Variety),
    category: text(cert.Category),
    grade: psaGrade(gradeText),
    gradeDescription: text(cert.GradeDescription) ?? gradeText,
    labelType: text(cert.LabelType),
    totalPopulation: int(cert.TotalPopulation),
    populationHigher: int(cert.PopulationHigher),
  };
}

// API pubblica ufficiale di PSA: verifica di un certificato per numero.
// Il token si genera dal proprio account su psacard.com/publicapi.
@Injectable()
export class PsaClient {
  private readonly logger = new Logger(PsaClient.name);

  get configured(): boolean {
    return Boolean(process.env.PSA_API_TOKEN);
  }

  async lookup(certNumber: string): Promise<PsaLookup> {
    const token = process.env.PSA_API_TOKEN;
    if (!token) return { status: 'not_configured' };
    try {
      const res = await fetch(`${API}/cert/GetByCertNumber/${encodeURIComponent(certNumber)}`, {
        headers: { Authorization: `bearer ${token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 204 || res.status === 404) return { status: 'not_found' };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as Raw;
      if (/no data found/i.test(typeof body.ServerMessage === 'string' ? body.ServerMessage : '')) return { status: 'not_found' };
      const cert = toPsaCert(body);
      return cert ? { status: 'ok', cert, raw: body } : { status: 'not_found' };
    } catch (error) {
      this.logger.warn(`Certificato PSA ${certNumber} non disponibile: ${String(error)}`);
      return { status: 'unavailable' };
    }
  }
}
