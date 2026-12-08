"use client";

import { cn } from "@/lib/cn";

/**
 * Schede a tutta larghezza con la scelta attiva sottolineata (su smartphone,
 * al posto di un controllo segmentato). Una sola scelta alla volta.
 */
export function UnderlineTabs<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("scroll-fade-x flex overflow-x-auto border-b border-border", className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative flex h-12 min-w-[6rem] flex-1 shrink-0 items-center justify-center px-3 text-[15px] font-medium transition-colors duration-150 focus-visible:bg-surface-hover focus-visible:outline-none",
              selected ? "text-accent-text" : "text-foreground-muted active:text-foreground",
            )}
          >
            {option.label}
            <span
              className={cn(
                "absolute inset-x-3 bottom-0 h-[3px] rounded-full transition-colors duration-150",
                selected ? "bg-accent-text" : "bg-transparent",
              )}
              aria-hidden
            />
          </button>
        );
      })}
    </div>
  );
}
