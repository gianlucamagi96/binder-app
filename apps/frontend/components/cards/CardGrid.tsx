import { Children, type ReactNode } from "react";
import type { GridDensity } from "@/hooks/usePersistentChoice";
import { CardSkeleton } from "@/components/Card";
import { cn } from "@/lib/cn";

/**
 * Oltre questa soglia le carte fuori schermo non vengono impaginate né
 * dipinte (content-visibility, vedi globals.css): un set da 300 carte costa
 * quanto le poche righe visibili, anche mentre si filtra o si scorre.
 */
const VIRTUALIZE_FROM = 36;

/** Griglia responsive di carte; la densità cambia la dimensione minima. */
export function CardGrid({
  density = "comfortable",
  className,
  children,
}: {
  density?: GridDensity;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("grid-cards", className)}
      data-density={density}
      data-virtualized={Children.count(children) >= VIRTUALIZE_FROM ? "" : undefined}
    >
      {children}
    </div>
  );
}

export function CardGridSkeleton({
  count = 12,
  density = "comfortable",
  framed = true,
}: {
  count?: number;
  density?: GridDensity;
  framed?: boolean;
}) {
  return (
    <div className="grid-cards" data-density={density} role="status" aria-label="Caricamento carte">
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} framed={framed} />
      ))}
    </div>
  );
}
