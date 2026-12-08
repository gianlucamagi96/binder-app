import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Breadcrumbs, type Crumb } from "@/components/ui/Breadcrumbs";

export function PageContainer({
  children,
  className = "",
  narrow = false,
  style,
}: {
  children: ReactNode;
  className?: string;
  narrow?: boolean;
  style?: CSSProperties;
}) {
  return (
    <div
      style={style}
      className={cn(
        "mx-auto flex w-full flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8 lg:px-8 xl:px-10",
        narrow ? "max-w-xl" : "max-w-[var(--content-max)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
  eyebrow,
  breadcrumbs,
  meta,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  eyebrow?: string;
  /** Percorso sopra il titolo, per le pagine di dettaglio. */
  breadcrumbs?: Crumb[];
  /** Badge o dati sintetici sotto il titolo. */
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {breadcrumbs && <Breadcrumbs items={breadcrumbs} />}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          {eyebrow && !breadcrumbs && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-foreground sm:text-[1.75rem]">
            {title}
          </h1>
          {description && (
            <p className="max-w-2xl text-sm leading-relaxed text-foreground-muted">{description}</p>
          )}
          {meta && <div className="flex flex-wrap items-center gap-2 pt-1">{meta}</div>}
        </div>
        {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
      </div>
    </div>
  );
}
