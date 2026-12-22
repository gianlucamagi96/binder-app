"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookMarked, CheckCircle2, AlertCircle, Heart, Pencil } from "lucide-react";
import type { FeaturedCard } from "@/lib/catalog";
import {
  CATALOG_HTML_LANG,
  CATALOG_LANGUAGE_INFO,
  catalogLanguageOf,
  displayName,
  fetchCardDetail,
  needsCardDetail,
} from "@/lib/catalog";
import type { BinderListItem, BinderSlot } from "@/lib/binders";
import { addCardToBinder, fetchBinders } from "@/lib/binders";
import type { WishlistSummary } from "@/lib/wishlist";
import {
  addToWishlist,
  createWishlist,
  fetchWishlists,
} from "@/lib/wishlist";
import { cardNumber, hasRarity, rarityTone } from "@/lib/card-display";
import {
  CONDITION_OPTIONS,
  LANGUAGE_OPTIONS,
  VARIANT_OPTIONS,
  optionLabel,
} from "@/lib/card-attributes";
import { gradedBadge } from "@/lib/graded";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, SheetHandle } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CardImage } from "@/components/cards/CardImage";
import { HoloCard } from "@/components/cards/HoloCard";
import { OwnershipControl } from "@/components/cards/OwnershipControl";
import { CardTagsSection } from "@/components/cards/CardTagsSection";
import { CardPricesSection } from "@/components/CardPricesSection";
import { CardAttributeFields } from "@/components/CardAttributeFields";

/** Dettaglio aperto da una tasca di un binder: cosa c'è nella tasca e come modificarla. */
export type BinderSlotContext = {
  slot: BinderSlot;
  onEdit: () => void;
};

type Props = {
  card: FeaturedCard;
  onClose: () => void;
  binderSlot?: BinderSlotContext;
  /** "Ce l'ho" / "Non ce l'ho" cambiato dal dettaglio. */
  onOwnershipChange?: (owned: boolean) => void;
  /** Carta inserita in un binder dal dettaglio. */
  onAddedToBinder?: (binderId: string) => void;
  /** Azione principale di chi apre il dettaglio (es. "È questa" nella scansione). */
  primaryAction?: CardDetailAction;
};

export type CardDetailAction = {
  label: string;
  /** Una riga sopra il pulsante: cosa succede toccandolo. */
  hint?: string;
  onClick: () => void;
};

const POKIFRAME_IMAGES = "https://cards.happread.com/";

/**
 * Il dettaglio di una carta, lo stesso in tutta l'app (catalogo, ricerca,
 * wishlist, chat, binder). Una carta arrivata da una ricerca ha solo nome,
 * immagine ed espansione: rarità, PS e tipi arrivano dal catalogo.
 */
export function CardDetailModal({
  card: initialCard,
  onClose,
  binderSlot,
  onOwnershipChange,
  onAddedToBinder,
  primaryAction,
}: Props) {
  const [details, setDetails] = useState<FeaturedCard | null>(null);
  const needsDetail = needsCardDetail(initialCard);
  useEffect(() => {
    if (!needsDetail) return;
    let cancelled = false;
    fetchCardDetail(initialCard.id)
      .then((detail) => {
        if (!cancelled) setDetails(detail);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [initialCard.id, needsDetail]);
  // L'immagine già a schermo resta quella: niente ricaricamento a metà.
  const card: FeaturedCard =
    needsDetail && details?.id === initialCard.id
      ? {
          ...details,
          image: initialCard.image ?? details.image,
          nameEn: initialCard.nameEn ?? details.nameEn,
        }
      : initialCard;
  const language = catalogLanguageOf(card.id);
  const langInfo = CATALOG_LANGUAGE_INFO[language];
  // Italiano, giapponese o cinese: l'edizione della carta è fissata dal catalogo.
  const edition = language === "en" ? null : langInfo.adjective;
  // Le carte cinesi senza scansione mostrano quella della stessa carta
  // giapponese; quelle in cinese semplificato, se manca, quella della carta
  // internazionale equivalente (solo per le rarità con l'illustrazione base).
  const isChinese = language === "zh-tw" || language === "zh-cn";
  const showsJapaneseImage = isChinese && Boolean(card.image && /\/ja\/|_JP_/.test(card.image));
  const showsInternationalImage =
    isChinese && Boolean(card.image && /assets\.tcgdex\.net\/en\//.test(card.image));
  // Le carte italiane senza scansione italiana su TCGdex: quella di PokiFrame,
  // o, se manca anche lì, quella della stessa carta inglese.
  const isItalian = language === "it";
  const showsPokiFrameImage = isItalian && Boolean(card.image?.startsWith(POKIFRAME_IMAGES));
  const [fallbackOf, setFallbackOf] = useState<string | null>(null);
  const usedFallback = fallbackOf !== null && fallbackOf === card.image;
  const showsEnglishImage =
    isItalian &&
    Boolean(card.image) &&
    (showsPokiFrameImage ? usedFallback : !/assets\.tcgdex\.net\/it\//.test(card.image!));
  const titleId = useId();
  const [binders, setBinders] = useState<BinderListItem[] | null>(null);
  const [bindersError, setBindersError] = useState(false);
  const [binderId, setBinderId] = useState("");
  const [wishlists, setWishlists] = useState<WishlistSummary[] | null>(null);
  const [wishlistId, setWishlistId] = useState("");
  const [quantity, setQuantity] = useState(1);
  // Una carta del catalogo italiano, giapponese o cinese è in quella lingua: parte già impostata.
  const [attributes, setAttributes] = useState({
    condition: "",
    language: langInfo.cardLanguage ?? "",
    variant: "",
  });
  const [busy, setBusy] = useState<"wishlist" | "binder" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    fetchBinders()
      .then((list) => {
        if (cancelled) return;
        setBinders(list);
        if (list.length === 1) setBinderId(list[0].id);
      })
      .catch(() => {
        if (!cancelled) {
          setBinders([]);
          setBindersError(true);
        }
      });

    fetchWishlists()
      .then(async (list) => {
        if (cancelled) return;
        if (list.length === 0) {
          const created = await createWishlist("Wishlist");
          if (cancelled) return;
          setWishlists([created]);
          setWishlistId(created.id);
          return;
        }
        setWishlists(list);
        setWishlistId(list[0].id);
      })
      .catch(() => {
        if (!cancelled) setWishlists([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleWishlist() {
    if (!wishlistId) {
      setFeedback({ tone: "error", text: "Seleziona una wishlist" });
      return;
    }
    setBusy("wishlist");
    setFeedback(null);
    try {
      await addToWishlist({ wishlistId, tcgdexCardId: card.id });
      const listName = wishlists?.find((w) => w.id === wishlistId)?.name ?? "wishlist";
      setFeedback({ tone: "ok", text: `Aggiunta a «${listName}»` });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Impossibile aggiungere alla wishlist",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleAddToBinder() {
    if (!binderId) {
      setFeedback({ tone: "error", text: "Seleziona un binder" });
      return;
    }
    setBusy("binder");
    setFeedback(null);
    try {
      const result = await addCardToBinder(binderId, card.id, {
        quantity,
        condition: attributes.condition || null,
        language: attributes.language || null,
        variant: attributes.variant || null,
      });
      onAddedToBinder?.(binderId);
      const binderName = binders?.find((b) => b.id === binderId)?.name ?? "binder";
      setFeedback({
        tone: "ok",
        text:
          result.mode === "checklist"
            ? `Segnata come posseduta in «${binderName}» (pag. ${result.pageNumber})`
            : `Inserita in «${binderName}» (pag. ${result.pageNumber})`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Impossibile aggiungere al binder",
      });
    } finally {
      setBusy(null);
    }
  }

  const number = cardNumber(card);
  const rarity = hasRarity(card.rarity) ? card.rarity : null;
  const setHref = card.set.id
    ? `/catalogo/espansioni/${encodeURIComponent(card.set.id)}?${new URLSearchParams({
        ...(language !== "en" ? { lang: language } : {}),
        card: card.id,
      })}`
    : null;

  return (
    <Dialog onClose={onClose} labelledBy={titleId} size="xl" swipeToClose>
      <SheetHandle />
      <div className="grid gap-0 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        {/* Immagine */}
        <div className="relative flex items-start justify-center px-6 pb-2 pt-4 md:sticky md:top-0 md:self-start md:border-r md:border-border md:bg-sunken md:p-8">
          <div className="flex w-48 flex-col items-center gap-2 sm:w-56 md:w-full">
            <HoloCard className="card-radius w-full overflow-hidden shadow-lg">
              <div className="card-radius relative aspect-[5/7] w-full overflow-hidden bg-sunken">
                <CardImage
                  src={card.image}
                  onFallback={() => setFallbackOf(card.image)}
                  name={displayName(card)}
                  priority
                  sizes="(min-width: 1024px) 26rem, (min-width: 768px) 20rem, 14rem"
                />
              </div>
            </HoloCard>
            {showsJapaneseImage && (
              <p className="text-center text-[11px] text-foreground-muted">
                Immagine dell&apos;edizione giapponese: stessa illustrazione, testo in giapponese.
              </p>
            )}
            {showsPokiFrameImage && !usedFallback && (
              <p className="text-center text-[11px] text-foreground-muted">
                Scansione italiana da PokiFrame.
              </p>
            )}
            {showsEnglishImage && (
              <p className="text-center text-[11px] text-foreground-muted">
                Immagine della stessa carta in inglese: stessa illustrazione, testo in inglese.
              </p>
            )}
            {showsInternationalImage && (
              <p className="text-center text-[11px] text-foreground-muted">
                Immagine della carta equivalente in inglese: testo in inglese, l&apos;illustrazione
                può differire.
              </p>
            )}
          </div>
        </div>

        {/* Informazioni e azioni */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-start justify-between gap-3 px-5 pt-4 sm:px-6 sm:pt-6">
            <div className="flex min-w-0 flex-col gap-1.5">
              {setHref ? (
                <Link
                  href={setHref}
                  onClick={onClose}
                  className="group inline-flex w-fit items-center gap-1 text-[13px] font-medium text-accent-text hover:underline"
                >
                  {displayName(card.set)}
                  <ArrowUpRight
                    className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100"
                    aria-hidden
                  />
                </Link>
              ) : (
                <p className="text-[13px] text-foreground-muted">{displayName(card.set)}</p>
              )}
              <h2
                id={titleId}
                className="font-display text-2xl font-semibold tracking-[-0.02em] text-foreground"
              >
                {displayName(card)}
              </h2>
              {(card.nameEn || card.set.nameEn) && (
                <p
                  lang={CATALOG_HTML_LANG[language]}
                  className="text-sm text-foreground-muted"
                >
                  {card.nameEn ? card.name : null}
                  {card.nameEn && card.set.nameEn ? " · " : null}
                  {card.set.nameEn ? card.set.name : null}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {edition && (
                  <Badge tone="accent">
                    {edition.charAt(0).toUpperCase() + edition.slice(1)}
                  </Badge>
                )}
                {number && (
                  <Badge mono title="Numero nel set">
                    #{number}
                  </Badge>
                )}
                {rarity && <Badge tone={rarityTone(rarity)}>{rarity}</Badge>}
                {card.hp !== null && <Badge mono>PS {card.hp}</Badge>}
                {card.types.map((type) => (
                  <Badge key={type}>{type}</Badge>
                ))}
              </div>
            </div>
            <DialogClose onClose={onClose} className="-mr-2 -mt-1" />
          </div>

          <div className="flex flex-col gap-5 px-5 py-5 sm:px-6">
            {binderSlot && <SlotSummary {...binderSlot} />}

            {/* Ce l'ho / Non ce l'ho: il binder personale "Le mie carte" */}
            <OwnershipControl cardId={card.id} onChange={onOwnershipChange} />

            {/* Wishlist: azione rapida */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              {wishlists && wishlists.length > 0 && (
                <div className="min-w-0 flex-1">
                  <Select
                    label="Wishlist"
                    value={wishlistId}
                    onChange={(event) => setWishlistId(event.target.value)}
                  >
                    {wishlists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.type === "MARKET" ? `${list.name} · fiera` : list.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <Button
                variant="secondary"
                onClick={handleWishlist}
                disabled={busy !== null || !wishlistId}
                className="w-full sm:w-auto"
              >
                <Heart className="h-4 w-4" aria-hidden />
                {busy === "wishlist" ? "Aggiunta…" : "Aggiungi alla wishlist"}
              </Button>
              {wishlists && wishlists.length === 0 && (
                <Button href="/wishlist" size="sm" variant="ghost" onClick={onClose}>
                  Crea una wishlist
                </Button>
              )}
            </div>

            <CardPricesSection
              cardId={card.id}
              edition={edition}
              filters={attributes}
              onFiltersChange={(filters) =>
                setAttributes((current) => ({ ...current, ...filters }))
              }
            />
            <Link
              href={`/gradate?tab=carta&card=${encodeURIComponent(card.id)}`}
              onClick={onClose}
              className="group -mt-2 inline-flex w-fit items-center gap-1 text-[13px] font-medium text-accent-text hover:underline"
            >
              Prezzi gradati e population (PSA, BGS, CGC, CCC, GRAAD)
              <ArrowUpRight className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100" aria-hidden />
            </Link>

            <CardTagsSection cardId={card.id} onNavigate={onClose} />

            <section
              aria-labelledby={`${titleId}-binder`}
              className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-sunken/60 p-4"
            >
              <div className="flex items-center gap-2">
                <BookMarked className="h-4 w-4 text-foreground-muted" aria-hidden />
                <h3 id={`${titleId}-binder`} className="text-sm font-semibold text-foreground">
                  Aggiungi a un binder
                </h3>
              </div>

              {binders === null && (
                <p className="text-sm text-foreground-muted" role="status">
                  Caricamento binder…
                </p>
              )}

              {bindersError && (
                <p className="text-sm text-danger-foreground">Impossibile caricare i binder.</p>
              )}

              {binders && binders.length === 0 && !bindersError && (
                <div className="flex flex-col items-start gap-2">
                  <p className="text-sm text-foreground-muted">
                    Non hai ancora un binder. Creane uno per inserire questa carta.
                  </p>
                  <Button href="/binders/new" variant="ember" size="sm" onClick={onClose}>
                    Crea binder
                  </Button>
                </div>
              )}

              {binders && binders.length > 0 && (
                <>
                  <Select
                    label="Binder"
                    value={binderId}
                    onChange={(event) => setBinderId(event.target.value)}
                  >
                    <option value="">Seleziona un binder…</option>
                    {binders.map((binder) => (
                      <option key={binder.id} value={binder.id}>
                        {binder.name}
                        {binder.type === "EXPANSION"
                          ? " · espansione"
                          : binder.type === "ARTIST"
                            ? " · artista"
                            : ""}
                      </option>
                    ))}
                  </Select>

                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Quantità"
                      type="number"
                      min={1}
                      inputMode="numeric"
                      value={quantity}
                      onChange={(event) =>
                        setQuantity(Math.max(1, Number(event.target.value) || 1))
                      }
                      className="font-mono"
                    />
                    <CardAttributeFields value={attributes} onChange={setAttributes} />
                  </div>

                  <Button
                    variant="ember"
                    onClick={handleAddToBinder}
                    disabled={busy !== null || !binderId}
                  >
                    <BookMarked className="h-4 w-4" aria-hidden />
                    {busy === "binder" ? "Inserimento…" : "Aggiungi al binder"}
                  </Button>
                </>
              )}
            </section>
          </div>

          <div className="sticky bottom-0 flex flex-col gap-2 px-5 pb-4 sm:px-6" aria-live="polite">
            {primaryAction && (
              <div className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-ember/30 bg-surface-elevated p-3 shadow-lg">
                {primaryAction.hint && (
                  <p className="text-[13px] text-foreground-secondary">{primaryAction.hint}</p>
                )}
                <Button variant="ember" onClick={primaryAction.onClick}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden />
                  {primaryAction.label}
                </Button>
              </div>
            )}
            {feedback && (
              <p
                role="status"
                className={cn(
                  "animate-dialog-in flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2.5 text-sm shadow-md",
                  feedback.tone === "ok"
                    ? "border-success/25 bg-surface-elevated text-foreground-secondary"
                    : "border-danger/25 bg-surface-elevated text-danger-foreground",
                )}
              >
                {feedback.tone === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
                )}
                {feedback.text}
              </p>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** La tasca del binder da cui si è aperto il dettaglio: copie, attributi, gradazione. */
function SlotSummary({ slot, onEdit }: BinderSlotContext) {
  const graded =
    slot.gradingCompany && slot.grade ? gradedBadge(slot.gradingCompany, slot.grade) : null;
  const copies =
    slot.quantity === 0 ? "Mancante" : slot.quantity === 1 ? "1 copia" : `${slot.quantity} copie`;
  const attributes = [
    optionLabel(VARIANT_OPTIONS, slot.variant),
    optionLabel(LANGUAGE_OPTIONS, slot.language),
    optionLabel(CONDITION_OPTIONS, slot.condition),
  ].filter(Boolean);

  return (
    <section
      aria-label="In questo binder"
      className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-sunken/60 p-3 pl-4"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="eyebrow">In questo binder · tasca {slot.position + 1}</p>
        <p className="text-sm font-medium text-foreground">
          {copies}
          {graded && ` · ${graded}`}
        </p>
        {attributes.length > 0 && (
          <p className="truncate text-xs text-foreground-muted">{attributes.join(" · ")}</p>
        )}
        {graded && slot.certNumber && (
          <p className="font-mono text-xs text-foreground-muted">Cert. {slot.certNumber}</p>
        )}
      </div>
      <Button variant="secondary" size="sm" onClick={onEdit}>
        <Pencil className="h-4 w-4" aria-hidden />
        Modifica
      </Button>
    </section>
  );
}
