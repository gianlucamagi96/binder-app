"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

/** Filtro attivabile (toggle). */
export function FilterChip({
  selected,
  onToggle,
  children,
  count,
}: {
  selected: boolean;
  onToggle: () => void;
  children: ReactNode;
  count?: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[background-color,border-color,color] duration-150",
        selected
          ? "border-accent/40 bg-accent-soft text-accent-text"
          : "border-border bg-surface text-foreground-secondary hover:border-border-strong hover:text-foreground",
      )}
    >
      {children}
      {count !== undefined && (
        <span
          className={cn(
            "font-mono text-[10px] tabular-nums",
            selected ? "text-accent-text/80" : "text-foreground-muted",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}

/** Filtro applicato, rimovibile con un clic. */
export function ActiveFilterChip({
  children,
  onRemove,
  label,
}: {
  children: ReactNode;
  onRemove: () => void;
  /** Descrizione accessibile, es. "Rimuovi filtro rarità Rare". */
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={label}
      title={label}
      className="group inline-flex h-7 items-center gap-1 rounded-full border border-accent/30 bg-accent-soft pl-2.5 pr-1.5 text-xs font-medium text-accent-text transition-colors hover:border-accent/60"
    >
      {children}
      <X className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100" aria-hidden />
    </button>
  );
}
