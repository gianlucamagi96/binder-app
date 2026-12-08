import type { ReactNode } from "react";
import type { GridDensity } from "@/hooks/usePersistentChoice";
import { CardSkeleton } from "@/components/Card";
import { cn } from "@/lib/cn";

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
    <div className={cn("grid-cards", className)} data-density={density}>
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
