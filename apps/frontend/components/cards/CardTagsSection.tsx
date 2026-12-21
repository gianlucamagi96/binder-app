"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Tag, X } from "lucide-react";
import {
  addPersonalCardTag,
  catalogSearchHref,
  fetchAutoCardTags,
  fetchPersonalCardTags,
  fetchPersonalTagSummaries,
  removePersonalCardTag,
  type AutoCardTag,
  type CardTagGroup,
  type PersonalCardTag,
  type PersonalTagSummary,
} from "@/lib/card-tags";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";

const GROUP_LABEL: Record<CardTagGroup, string> = {
  category: "Categoria",
  type: "Tipo",
  mechanic: "Meccanica",
  rarity: "Rarità",
  pokemon: "Pokémon",
  illustrator: "Illustratore",
  variant: "Variante",
  regulation: "Regolamento",
};

const CHIP =
  "inline-flex max-w-full items-center gap-1 truncate rounded-[var(--radius-sm)] border px-1.5 py-px text-[11px] font-medium leading-[1.125rem] transition-colors";

/**
 * Tag di ricerca della carta: quelli automatici (dal catalogo) e quelli
 * personali dell'utente. Un tag porta alla ricerca nel catalogo con le sue
 * parole, nella lingua della carta.
 */
export function CardTagsSection({ cardId, onNavigate }: { cardId: string; onNavigate?: () => void }) {
  const titleId = useId();
  const suggestionsId = useId();
  // Legati alla carta: aprendo un'altra carta valgono null finché non arrivano i suoi.
  const [autoState, setAutoState] = useState<{ cardId: string; tags: AutoCardTag[] } | null>(null);
  const [personalState, setPersonalState] = useState<{ cardId: string; tags: PersonalCardTag[] } | null>(
    null,
  );
  const auto = autoState?.cardId === cardId ? autoState.tags : null;
  const personal = personalState?.cardId === cardId ? personalState.tags : null;
  const setPersonal = (tags: PersonalCardTag[]) => setPersonalState({ cardId, tags });
  const [suggestions, setSuggestions] = useState<PersonalTagSummary[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const setAuto = (tags: AutoCardTag[]) => !cancelled && setAutoState({ cardId, tags });
    const setOwn = (tags: PersonalCardTag[]) => !cancelled && setPersonalState({ cardId, tags });
    fetchAutoCardTags(cardId)
      .then(setAuto)
      .catch(() => setAuto([]));
    fetchPersonalCardTags(cardId)
      .then(setOwn)
      .catch(() => setOwn([]));
    fetchPersonalTagSummaries()
      .then((tags) => !cancelled && setSuggestions(tags))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  async function handleAdd(event: FormEvent) {
    event.preventDefault();
    const tag = draft.trim();
    if (!tag || busy) return;
    setBusy(true);
    setError(null);
    try {
      setPersonal(await addPersonalCardTag(cardId, tag));
      setDraft("");
      if (!suggestions.some((s) => s.tag.toLowerCase() === tag.toLowerCase())) {
        setSuggestions((current) => [...current, { tag, tagKey: tag.toLowerCase(), count: 1 }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile aggiungere il tag");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(tag: PersonalCardTag) {
    setBusy(true);
    setError(null);
    try {
      setPersonal(await removePersonalCardTag(cardId, tag.tagKey));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile togliere il tag");
    } finally {
      setBusy(false);
    }
  }

  const own = new Set(personal?.map((tag) => tag.tagKey));
  const available = suggestions.filter((tag) => !own.has(tag.tagKey));

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <Tag className="h-4 w-4 text-foreground-muted" aria-hidden />
        <h3 id={titleId} className="text-sm font-semibold text-foreground">
          Tag di ricerca
        </h3>
      </div>

      {auto === null ? (
        <p className="text-xs text-foreground-muted" role="status">
          Caricamento tag…
        </p>
      ) : auto.length === 0 ? (
        <p className="text-xs text-foreground-muted">Nessun tag automatico per questa carta.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Tag automatici">
          {auto.map((tag) => (
            <li key={tag.key} className="max-w-full">
              <Link
                href={catalogSearchHref(tag.query, cardId)}
                onClick={onNavigate}
                title={`${GROUP_LABEL[tag.group]}: cerca "${tag.query}"`}
                className={cn(
                  CHIP,
                  tag.group === "illustrator"
                    ? "border-accent/25 bg-accent-soft text-accent-text hover:bg-accent-soft/70"
                    : "border-border bg-surface-hover/60 text-foreground-secondary hover:bg-surface-hover",
                )}
              >
                {tag.label}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {personal !== null && (
        <div className="flex flex-col gap-2">
          {personal.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="I tuoi tag">
              {personal.map((tag) => (
                <li key={tag.tagKey} className="inline-flex max-w-full items-center">
                  <Link
                    href={catalogSearchHref(tag.tag, cardId)}
                    onClick={onNavigate}
                    title={`Cerca "${tag.tag}"`}
                    className={cn(
                      CHIP,
                      "rounded-r-none border-r-0 border-ember/25 bg-ember-soft text-ember hover:bg-ember-soft/70",
                    )}
                  >
                    {tag.tag}
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemove(tag)}
                    disabled={busy}
                    aria-label={`Togli il tag ${tag.tag}`}
                    className="inline-flex h-[1.25rem] items-center rounded-r-[var(--radius-sm)] border border-ember/25 bg-ember-soft px-1 text-ember hover:bg-ember-soft/60 disabled:opacity-50"
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={handleAdd} className="flex items-center gap-2">
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              list={suggestionsId}
              maxLength={40}
              placeholder="Aggiungi un tuo tag (es. deck lugia)"
              aria-label="Nuovo tag personale"
              className="h-8 min-w-0 flex-1 rounded-[var(--radius-md)] border border-border bg-sunken px-2.5 text-sm text-foreground shadow-xs placeholder:text-foreground-muted transition-[border-color,box-shadow,background-color] duration-150 hover:border-border-strong focus-visible:border-accent focus-visible:bg-surface focus-visible:shadow-[0_0_0_3px_var(--color-accent-soft)] focus-visible:outline-none"
            />
            <datalist id={suggestionsId}>
              {available.map((tag) => (
                <option key={tag.tagKey} value={tag.tag} />
              ))}
            </datalist>
            <Button type="submit" size="sm" variant="secondary" disabled={busy || !draft.trim()}>
              <Plus className="h-4 w-4" aria-hidden />
              Aggiungi
            </Button>
          </form>
          {error && <p className="text-xs text-danger-foreground">{error}</p>}
        </div>
      )}
    </section>
  );
}
