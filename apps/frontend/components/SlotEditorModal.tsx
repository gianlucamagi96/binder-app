"use client";

import { useEffect, useId, useState } from "react";
import { Search } from "lucide-react";
import type { BinderSlot, CardSearchResult, SlotInput } from "@/lib/binders";
import {
  CATALOG_HTML_LANG,
  CATALOG_LANGUAGE_INFO,
  CATALOG_LANGUAGE_OPTIONS,
  catalogLanguageOf,
  displayName,
  searchCatalogCards,
  type CatalogLanguage,
} from "@/lib/catalog";
import { useCatalogLanguage } from "@/hooks/usePersistentChoice";
import { CardAttributeFields } from "@/components/CardAttributeFields";
import { GradingFields, gradingProblem, type GradingValue } from "@/components/graded/GradingFields";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Dialog, DialogClose, SheetHandle } from "@/components/ui/Dialog";
import { CardImage } from "@/components/cards/CardImage";

type Props = {
  slot: BinderSlot;
  onClose: () => void;
  onSave: (input: SlotInput) => Promise<void>;
};

export function SlotEditorModal({ slot, onClose, onSave }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<CardSearchResult | null>(
    slot.tcgdexCardId && slot.card
      ? { id: slot.card.id, name: slot.card.name, nameEn: slot.card.nameEn, image: slot.card.image }
      : null,
  );
  const [quantity, setQuantity] = useState(slot.quantity || 1);
  const [attributes, setAttributes] = useState({
    condition: slot.condition ?? "",
    language: slot.language ?? "",
    variant: slot.variant ?? "",
  });
  const [grading, setGrading] = useState<GradingValue>({
    company: slot.gradingCompany ?? "",
    grade: slot.grade ?? "",
    cert: slot.certNumber ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useCatalogLanguage();
  const titleId = useId();

  useEffect(() => {
    if (query.trim().length < 2) {
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timeout = setTimeout(() => {
      searchCatalogCards(query, { limit: 15, page: 1, lang })
        .then((data) => {
          if (!cancelled) setResults(data.items ?? []);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query, lang]);

  function selectCard(result: CardSearchResult) {
    setSelected(result);
    // Una carta del catalogo giapponese o cinese è in quella lingua, se non è già scelta.
    const cardLanguage = CATALOG_LANGUAGE_INFO[catalogLanguageOf(result.id)].cardLanguage;
    if (cardLanguage) {
      setAttributes((current) => (current.language ? current : { ...current, language: cardLanguage }));
    }
  }

  const visibleResults = query.trim().length >= 2 ? results : [];

  async function handleSave() {
    if (!selected) return;
    const problem = gradingProblem(grading);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        tcgdexCardId: selected.id,
        quantity,
        condition: attributes.condition || null,
        language: attributes.language || null,
        variant: attributes.variant || null,
        gradingCompany: grading.company || null,
        grade: grading.company ? grading.grade : null,
        certNumber: grading.company ? grading.cert.trim() || null : null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile salvare la carta in questo slot");
      setSaving(false);
    }
  }

  async function handleClear() {
    setSaving(true);
    setError(null);
    try {
      await onSave({ tcgdexCardId: null });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile svuotare lo slot");
      setSaving(false);
    }
  }

  return (
    <Dialog onClose={onClose} labelledBy={titleId} size="sm" dismissible={!saving}>
      <SheetHandle />
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <p className="eyebrow">Slot {slot.position + 1}</p>
            <h2
              id={titleId}
              className="font-display text-lg font-semibold tracking-tight text-foreground"
            >
              {slot.tcgdexCardId ? "Modifica slot" : "Aggiungi una carta"}
            </h2>
          </div>
          <DialogClose onClose={onClose} className="-mr-2" />
        </div>

        {selected ? (
          <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-sunken p-3">
            <div className="card-radius relative aspect-[5/7] w-16 shrink-0 overflow-hidden bg-background shadow-card">
              <CardImage src={selected.image} name={selected.name} sizes="4rem" priority />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm font-semibold text-foreground">
                {displayName(selected)}
              </span>
              {selected.nameEn && (
                <span
                  lang={CATALOG_HTML_LANG[catalogLanguageOf(selected.id)]}
                  className="-mt-1 truncate text-xs text-foreground-muted"
                >
                  {selected.name}
                </span>
              )}
              {selected.set && (
                <span className="truncate text-xs text-foreground-muted">
                  {catalogLanguageOf(selected.id) !== "en" &&
                    `Edizione ${CATALOG_LANGUAGE_INFO[catalogLanguageOf(selected.id)].adjective} · `}
                  {displayName(selected.set)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="w-fit text-xs font-medium text-accent-text hover:underline"
              >
                Cambia carta
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  type="search"
                  data-autofocus
                  placeholder={
                    lang !== "en"
                      ? `Nome ${CATALOG_LANGUAGE_INFO[lang].languageName} o inglese…`
                      : "Cerca una carta per nome…"
                  }
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Cerca carta"
                  leading={<Search className="h-4 w-4" aria-hidden />}
                />
              </div>
              <SegmentedControl<CatalogLanguage>
                label="Lingua del catalogo"
                size="sm"
                value={lang}
                onChange={setLang}
                options={CATALOG_LANGUAGE_OPTIONS}
              />
            </div>
            {searching && (
              <p className="text-xs text-foreground-muted" role="status">
                Ricerca in corso…
              </p>
            )}
            {!searching && visibleResults.length > 0 && (
              <div className="scroll-thin flex max-h-72 flex-col gap-0.5 overflow-y-auto rounded-[var(--radius-md)] border border-border p-1">
                {visibleResults.map((result) => (
                  <button
                    key={result.id}
                    type="button"
                    onClick={() => selectCard(result)}
                    className="flex min-h-12 items-center gap-3 rounded-[var(--radius-sm)] p-2 text-left transition-colors duration-150 hover:bg-surface-hover"
                  >
                    <div className="card-radius relative aspect-[5/7] w-10 shrink-0 overflow-hidden bg-sunken">
                      <CardImage src={result.image} name={result.name} sizes="2.5rem" />
                    </div>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium text-foreground">
                        {displayName(result)}
                        {result.nameEn && (
                          <span
                            lang={CATALOG_HTML_LANG[catalogLanguageOf(result.id)]}
                            className="ml-1.5 text-xs font-normal text-foreground-muted"
                          >
                            {result.name}
                          </span>
                        )}
                      </span>
                      {result.set && (
                        <span className="truncate text-xs text-foreground-muted">
                          {displayName(result.set)}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {!searching && query.trim().length >= 2 && visibleResults.length === 0 && (
              <p className="rounded-[var(--radius-md)] bg-surface-hover px-3 py-4 text-center text-xs text-foreground-muted">
                Nessuna carta trovata per &ldquo;{query}&rdquo;.
              </p>
            )}
            {query.trim().length < 2 && (
              <p className="text-xs text-foreground-muted">Digita almeno 2 caratteri.</p>
            )}
          </div>
        )}

        {selected && (
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Quantità"
              id="quantity"
              type="number"
              min={0}
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              hint={quantity === 0 ? "0 = carta mancante" : undefined}
              className="font-mono"
            />
            <CardAttributeFields value={attributes} onChange={setAttributes} />
            <div className="col-span-2">
              <GradingFields value={grading} onChange={setGrading} />
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-[var(--radius-md)] bg-danger-soft px-3 py-2 text-sm text-danger-foreground"
          >
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:gap-3">
          {slot.tcgdexCardId && (
            <Button variant="destructive" onClick={handleClear} disabled={saving}>
              Svuota slot
            </Button>
          )}
          {selected && (
            <Button variant="primary" onClick={handleSave} disabled={saving} className="flex-1">
              {saving ? "Salvataggio…" : "Salva"}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
