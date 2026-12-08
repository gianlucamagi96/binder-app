"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type SegmentOption<T extends string> = {
  value: T;
  label: ReactNode;
  /** Testo per tooltip e screen reader quando l'etichetta è solo un'icona. */
  title?: string;
  count?: number;
};

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: SegmentOption<T>[];
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-[var(--radius-md)] border border-border bg-sunken p-0.5",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            aria-label={option.title}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-[calc(var(--radius-md)-2px)] font-medium transition-[background-color,color,box-shadow] duration-150 [&_svg]:h-4 [&_svg]:w-4",
              size === "sm" ? "h-8 min-w-8 px-2 text-xs" : "h-9 min-w-9 px-3 text-[13px]",
              active
                ? "bg-surface-hover text-foreground shadow-xs"
                : "text-foreground-muted hover:text-foreground",
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span className="font-mono text-[11px] tabular-nums text-foreground-muted">
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
