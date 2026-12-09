"use client";

import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import {
  CERT_PATTERN,
  COMPANIES,
  COMPANY_INFO,
  GRADES_BY_COMPANY,
  gradeLabel,
  type GradingCompany,
} from "@/lib/graded";

export type GradingValue = { company: GradingCompany | ""; grade: string; cert: string };

/** Errore da mostrare prima di salvare, o null se i campi sono coerenti. */
export function gradingProblem(value: GradingValue): string | null {
  if (!value.company) return null;
  if (!value.grade) return `Scegli il voto ${COMPANY_INFO[value.company].short}`;
  if (value.cert.trim() && !CERT_PATTERN.test(value.cert.trim())) {
    return "Il numero di certificato può contenere solo cifre, lettere e trattini";
  }
  return null;
}

export function GradingFields({
  value,
  onChange,
}: {
  value: GradingValue;
  onChange: (next: GradingValue) => void;
}) {
  const grades = value.company ? GRADES_BY_COMPANY[value.company] : [];
  return (
    <fieldset className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border p-3">
      <legend className="px-1 text-xs font-medium uppercase tracking-wider text-foreground-muted">
        Gradazione
      </legend>
      <div className="grid grid-cols-2 gap-3">
        <Select
          label="Società"
          value={value.company}
          onChange={(event) => {
            const company = event.target.value as GradingCompany | "";
            // Il voto resta solo se esiste anche nella scala della nuova società.
            const keep = company && GRADES_BY_COMPANY[company].includes(value.grade);
            onChange({ company, grade: keep ? value.grade : "", cert: company ? value.cert : "" });
          }}
        >
          <option value="">Non gradata</option>
          {COMPANIES.map((company) => (
            <option key={company} value={company}>
              {COMPANY_INFO[company].name}
            </option>
          ))}
        </Select>
        {value.company && (
          <Select
            label="Voto"
            value={value.grade}
            onChange={(event) => onChange({ ...value, grade: event.target.value })}
          >
            <option value="">Scegli…</option>
            {grades.map((grade) => (
              <option key={grade} value={grade}>
                {gradeLabel(grade)}
              </option>
            ))}
          </Select>
        )}
      </div>
      {value.company && (
        <Input
          label="Numero di certificato (facoltativo)"
          inputMode="text"
          autoComplete="off"
          value={value.cert}
          placeholder={COMPANY_INFO[value.company].certDigits}
          onChange={(event) => onChange({ ...value, cert: event.target.value })}
          hint="Serve per verificarla e, con PSA, per la population."
          className="font-mono"
        />
      )}
    </fieldset>
  );
}
