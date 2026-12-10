"use client";

import type { ReactNode } from "react";
import type { FeaturedCard } from "@/lib/catalog";
import { cardNumber, hasRarity, rarityTone } from "@/lib/card-display";
import {
  CATALOG_HTML_LANG,
  CATALOG_LANGUAGE_INFO,
  catalogLanguageOf,
  displayName,
} from "@/lib/catalog";
import { cn } from "@/lib/cn";
import { CardImage } from "@/components/cards/CardImage";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";

export function CardSkeleton({ framed = false }: { framed?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2.5",
        framed && "rounded-[var(--radius-xl)] border border-border bg-surface p-2.5",
      )}
      aria-hidden
    >
      <Skeleton className="card-radius aspect-[5/7] w-full" />
      <div className="flex flex-col gap-1.5 px-0.5">
        <Skeleton className="h-3.5 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
    </div>
  );
}

/**
 * Carta del catalogo. L'immagine è l'elemento principale; sotto, nome, set,
 * numero e rarità. All'hover (o al focus) compaiono tipi e PS. Le carte
 * giapponesi e cinesi con un nome inglese noto lo mostrano in alto e il nome
 * originale subito sotto.
 */
export function Card({
  card,
  onClick,
  actions,
  showSet = true,
  highlighted = false,
  priority = false,
  framed = false,
}: {
  card: FeaturedCard;
  onClick?: () => void;
  /** Azioni sovrapposte in alto a destra (es. rimuovi dalla wishlist). */
  actions?: ReactNode;
  /** Nelle pagine di un'espansione il set è implicito. */
  showSet?: boolean;
  highlighted?: boolean;
  priority?: boolean;
  /** Riquadro con bordo attorno a immagine e dati (le griglie delle pagine). */
  framed?: boolean;
}) {
  const number = cardNumber(card);
  const rarity = hasRarity(card.rarity) ? card.rarity : null;
  const stats = [card.types.join(" · "), card.hp !== null ? `PS ${card.hp}` : ""].filter(Boolean);
  const setName = card.set.name && card.set.name !== "—" ? displayName(card.set) : null;
  const lang = catalogLanguageOf(card.id);
  const langInfo = CATALOG_LANGUAGE_INFO[lang];
  const name = displayName(card);

  const body = (
    <>
      <div
        className={cn(
          "card-radius relative aspect-[5/7] w-full overflow-hidden bg-sunken shadow-card transition-[transform,box-shadow] duration-200 ease-out",
          onClick &&
            "group-hover:-translate-y-1 group-hover:shadow-card-hover group-focus-visible:-translate-y-1 group-focus-visible:shadow-card-hover",
          highlighted && "ring-2 ring-accent-text ring-offset-2 ring-offset-background",
        )}
      >
        <CardImage src={card.image} name={name} priority={priority} />
        {onClick && (
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-transparent to-white/10 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
            aria-hidden
          />
        )}
        {stats.length > 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-2.5 pb-2 pt-6 opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
            aria-hidden
          >
            <p className="truncate font-mono text-[11px] text-white/90">{stats.join(" · ")}</p>
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1 px-0.5">
        <p className="truncate text-[13px] font-medium leading-snug text-foreground">{name}</p>
        {card.nameEn && (
          <p
            lang={CATALOG_HTML_LANG[lang]}
            className="-mt-0.5 truncate text-[11px] leading-snug text-foreground-muted"
          >
            {card.name}
          </p>
        )}
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-foreground-muted">
          {langInfo.badge && (
            <span
              className="shrink-0 rounded-[3px] border border-border px-1 font-mono text-[10px] leading-4 text-foreground-secondary"
              title={`Carta ${langInfo.adjective}`}
            >
              {langInfo.badge}
            </span>
          )}
          {showSet && setName && (
            <span className="min-w-0 truncate" title={card.set.nameEn ? card.set.name : undefined}>
              {setName}
            </span>
          )}
          {number && (
            <span className="shrink-0 font-mono text-[11px] tabular-nums">
              {showSet && setName ? "· " : ""}#{number}
            </span>
          )}
        </div>
        {rarity && (
          <div className="flex min-w-0">
            <Badge tone={rarityTone(rarity)} title={rarity}>
              {rarity}
            </Badge>
          </div>
        )}
      </div>
    </>
  );

  return (
    <div
      className={cn(
        "group/tile relative min-w-0",
        framed &&
          "rounded-[var(--radius-xl)] border border-border bg-surface p-2.5 transition-colors duration-150 hover:border-border-strong",
      )}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-haspopup="dialog"
          className="group flex w-full flex-col gap-2.5 rounded-[var(--radius-md)] text-left focus-visible:outline-none"
        >
          {body}
        </button>
      ) : (
        <article className="group flex w-full flex-col gap-2.5">{body}</article>
      )}
      {actions && (
        <div
          className={cn("absolute z-10 flex gap-1", framed ? "right-4 top-4" : "right-1.5 top-1.5")}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
