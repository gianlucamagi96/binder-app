"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft, CircleUserRound, Heart, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { CircleButton } from "@/components/ui/CircleButton";
import { isNavActive } from "@/components/shell/nav";

/**
 * Riga in cima alle pagine su smartphone: indietro (nelle pagine di
 * dettaglio), la ricerca a "pillola" e i pulsanti tondi per wishlist e
 * profilo (la scansione è al centro della barra inferiore). `search` sostituisce il pulsante di ricerca con un campo vero
 * (la pagina Cerca).
 */
export function MobileTopBar({
  onBack,
  onSearch,
  search,
  className,
}: {
  onBack?: () => void;
  onSearch?: () => void;
  search?: ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  return (
    <div
      className={cn("sticky top-0 z-20 bg-background/85 backdrop-blur-xl md:hidden", className)}
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="flex h-[4.5rem] items-center gap-2 px-3">
        {onBack && (
          <CircleButton label="Indietro" onClick={onBack}>
            <ArrowLeft aria-hidden />
          </CircleButton>
        )}
        {search ?? (
          <button
            type="button"
            onClick={onSearch}
            aria-label="Cerca carte ed espansioni"
            className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full border border-border-strong bg-surface/70 px-4 text-left text-[15px] text-foreground-muted transition-colors active:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
          >
            <Search className="h-5 w-5 shrink-0 text-foreground-secondary" strokeWidth={1.9} aria-hidden />
            <span className="truncate">Cerca carte e set</span>
          </button>
        )}
        <CircleButton label="Wishlist" href="/wishlist" active={isNavActive(pathname, "/wishlist")}>
          <Heart aria-hidden />
        </CircleButton>
        <CircleButton label="Profilo" href="/profilo" active={isNavActive(pathname, "/profilo")}>
          <CircleUserRound aria-hidden />
        </CircleButton>
      </div>
    </div>
  );
}
