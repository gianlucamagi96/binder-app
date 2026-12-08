import type { ReactNode } from "react";
import type { BinderDetail } from "@/lib/binders";
import { euro, type BinderValue } from "@/lib/collection";
import { cn } from "@/lib/cn";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";

const TYPE_LABELS: Record<BinderDetail["type"], string> = {
  GAME: "Gioco",
  EXPANSION: "Espansione",
  ARTIST: "Artista",
  FREE: "Libero",
  COLLECTION: "Le mie carte",
};

function Meta({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 sm:border-l sm:border-border sm:pl-6 sm:first:border-l-0 sm:first:pl-0",
        className,
      )}
    >
      <dt className="text-xs text-foreground-muted">{label}</dt>
      <dd className="truncate text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

/**
 * Intestazione del binder: titolo grande, riga di metadati e azioni. Su
 * smartphone è compatta (avanzamento e valore, il resto in "Dettagli") perché
 * il binder resti nel primo schermo.
 * `value` arriva dal riepilogo della collezione (null finché non è pronto).
 */
export function BinderHeader({
  binder,
  value,
  valueLoading = false,
  actions,
}: {
  binder: BinderDetail;
  value: BinderValue | null;
  valueLoading?: boolean;
  actions?: ReactNode;
}) {
  const list = value?.checklist ?? null;
  const created = new Date(binder.createdAt);
  const createdLabel = Number.isNaN(created.getTime())
    ? "—"
    : created.toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });

  return (
    <header className="flex flex-col gap-4 sm:gap-6">
      <h1 className="font-display text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
        {binder.name}
      </h1>

      <div className="flex flex-col gap-4 sm:gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2.5 sm:hidden">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-foreground-secondary">
              {TYPE_LABELS[binder.type]} ·{" "}
              {value ? (
                <span className="font-medium tabular-nums text-foreground">
                  {list ? `${list.owned}/${list.total} carte` : `${value.copies} copie`}
                </span>
              ) : (
                "…"
              )}
            </span>
            {value ? (
              <span className="shrink-0 font-semibold tabular-nums text-success">
                {euro.format(value.value)}
              </span>
            ) : valueLoading ? (
              <Skeleton className="h-5 w-20" />
            ) : null}
          </div>
          {list && list.total > 0 && (
            <ProgressBar
              value={(list.owned / list.total) * 100}
              label={`Completamento ${binder.name}`}
              tone={list.owned >= list.total ? "success" : "accent"}
            />
          )}
          <details className="group">
            <summary className="w-fit cursor-pointer list-none text-xs font-medium text-foreground-muted transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Mostra dettagli</span>
              <span className="hidden group-open:inline">Nascondi dettagli</span>
            </summary>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
              <Meta label="Creato il">{createdLabel}</Meta>
              <Meta label="Formato">
                <span className="font-mono tabular-nums">
                  {binder.rows}×{binder.cols}
                </span>{" "}
                · {binder.totalPages} {binder.totalPages === 1 ? "pagina" : "pagine"}
              </Meta>
              {list && list.missing > 0 && (
                <Meta label="Per completarlo">
                  <span className="tabular-nums">~{euro.format(list.missingCost)}</span>
                </Meta>
              )}
            </dl>
          </details>
        </div>

        <dl className="hidden sm:flex sm:flex-wrap sm:items-start sm:gap-x-6 sm:gap-y-4">
          <Meta label="Tipo">{TYPE_LABELS[binder.type]}</Meta>
          <Meta label="Creato il">{createdLabel}</Meta>
          <Meta label={list ? "Carte" : "Copie"}>
            {value ? (
              <span className="font-mono tabular-nums">
                {list ? `${list.owned}/${list.total}` : value.copies}
              </span>
            ) : valueLoading ? (
              <Skeleton className="h-5 w-14" />
            ) : (
              "—"
            )}
          </Meta>
          <Meta label="Valore di mercato">
            {value ? (
              <span className="tabular-nums text-success">{euro.format(value.value)}</span>
            ) : valueLoading ? (
              <Skeleton className="h-5 w-20" />
            ) : (
              "—"
            )}
          </Meta>
          {list && list.missing > 0 && (
            <Meta label="Per completarlo">
              <span className="tabular-nums">~{euro.format(list.missingCost)}</span>
            </Meta>
          )}
          <Meta label="Formato">
            <span className="font-mono tabular-nums">
              {binder.rows}×{binder.cols}
            </span>{" "}
            · {binder.totalPages} {binder.totalPages === 1 ? "pagina" : "pagine"}
          </Meta>
        </dl>

        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
