"use client";

import { forwardRef, type InputHTMLAttributes } from "react";
import { Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Etichetta accessibile (il campo non ha label visibile). */
  label: string;
  loading?: boolean;
  /** Scorciatoia mostrata a destra quando il campo è vuoto, es. "/". */
  shortcut?: string;
  size?: "md" | "lg";
  /** "pill": bordi del tutto arrotondati (barra di ricerca su smartphone). */
  shape?: "rounded" | "pill";
};

export const SearchField = forwardRef<HTMLInputElement, Props>(function SearchField(
  {
    value,
    onValueChange,
    label,
    loading = false,
    shortcut,
    size = "md",
    shape = "rounded",
    className,
    ...props
  },
  ref,
) {
  const large = size === "lg";
  return (
    <div className={cn("relative w-full", className)}>
      <Search
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-foreground-muted",
          large ? "left-4 h-5 w-5" : "left-3 h-4 w-4",
        )}
        strokeWidth={1.75}
        aria-hidden
      />
      <input
        ref={ref}
        type="search"
        aria-label={label}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.stopPropagation();
            onValueChange("");
          }
        }}
        className={cn(
          "w-full border text-foreground shadow-xs placeholder:text-foreground-muted transition-[border-color,box-shadow,background-color] duration-150 hover:border-border-strong focus-visible:border-accent focus-visible:bg-surface focus-visible:shadow-[0_0_0_3px_var(--color-accent-soft)] focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden",
          large ? "h-12 pl-12 text-[15px]" : "h-10 pl-9 text-sm",
          // La pillola non mostra la scorciatoia da tastiera: basta lo spazio per la X.
          shape === "pill"
            ? "rounded-full border-border-strong bg-surface/70 pr-12"
            : cn("rounded-[var(--radius-lg)] border-border bg-sunken", large ? "pr-24" : "pr-20"),
        )}
        {...props}
      />
      <div className="absolute inset-y-0 right-1.5 flex items-center gap-1">
        {loading && (
          <Loader2
            className="h-4 w-4 animate-spin text-foreground-muted"
            aria-label="Ricerca in corso"
          />
        )}
        {value ? (
          <button
            type="button"
            onClick={() => onValueChange("")}
            aria-label="Cancella ricerca"
            title="Cancella (Esc)"
            className="flex h-8 w-8 items-center justify-center rounded-full text-foreground-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          shortcut &&
          shape !== "pill" && (
            <kbd className="mr-1.5 hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-foreground-muted sm:inline">
              {shortcut}
            </kbd>
          )
        )}
      </div>
    </div>
  );
});
