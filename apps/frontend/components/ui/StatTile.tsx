import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Indicatore numerico (KPI) con etichetta e nota opzionale. */
export function StatTile({
  label,
  value,
  hint,
  icon,
  emphasis = false,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  /** Evidenzia il dato principale della pagina. */
  emphasis?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-[var(--radius-lg)] border bg-surface p-4 shadow-xs",
        emphasis ? "border-ember/25" : "border-border",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow min-w-0 leading-snug">{label}</p>
        {icon && <span className="text-foreground-muted [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      </div>
      <p
        className={cn(
          "truncate font-semibold tabular-nums tracking-tight",
          emphasis ? "text-2xl text-ember sm:text-[1.75rem]" : "text-xl text-foreground sm:text-2xl",
        )}
      >
        {value}
      </p>
      {hint && <p className="line-clamp-2 text-xs text-foreground-muted">{hint}</p>}
    </div>
  );
}
