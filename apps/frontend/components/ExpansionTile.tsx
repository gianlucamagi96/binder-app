import Link from "next/link";
import { CATALOG_HTML_LANG, displayName, type CatalogLanguage, type Expansion } from "@/lib/catalog";
import { cn } from "@/lib/cn";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";

export function ExpansionTileSkeleton() {
  return (
    <div
      className="flex w-full flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-3"
      aria-hidden
    >
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-3.5 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}

export function formatReleaseDate(dateString: string, month: "short" | "long" = "short") {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("it-IT", {
    day: "numeric",
    month,
    year: "numeric",
  });
}

function ExpansionTileContent({
  expansion,
  owned,
  lang,
}: {
  expansion: Expansion;
  owned?: number;
  lang: CatalogLanguage;
}) {
  const htmlLang = CATALOG_HTML_LANG[lang];
  const total = expansion.cardCount.total;
  const percent = owned !== undefined && total > 0 ? (owned / total) * 100 : null;
  return (
    <>
      <div className="relative flex h-24 w-full items-center justify-center rounded-[var(--radius-md)] bg-sunken px-4 pb-3 pt-6 transition-colors duration-150 group-hover:bg-background">
        {expansion.releaseDate && (
          <span className="absolute right-1.5 top-1.5 rounded-full border border-border bg-surface/90 px-2 py-0.5 font-mono text-[10px] tabular-nums text-foreground-secondary">
            {formatReleaseDate(expansion.releaseDate)}
          </span>
        )}
        {expansion.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={expansion.logo}
            alt=""
            className="max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-[1.04]"
            loading="lazy"
            decoding="async"
          />
        ) : (
          // Senza logo (es. set giapponesi) il nome è già sotto: qui basta la sigla.
          <span className="rounded-[var(--radius-sm)] border border-border bg-surface px-2 py-1 font-mono text-xs font-medium tracking-wide text-foreground-secondary">
            {expansion.id}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
        <p className="truncate text-[13px] font-medium text-foreground" title={displayName(expansion)}>
          {displayName(expansion)}
        </p>
        {expansion.nameEn && (
          <p lang={htmlLang} className="truncate text-[11px] text-foreground-muted" title={expansion.name}>
            {expansion.name}
          </p>
        )}
        {percent === null ? (
          <p className="truncate font-mono text-[11px] tabular-nums text-foreground-muted">
            {total} carte
          </p>
        ) : (
          <div className="mt-1 flex flex-col gap-1.5">
            <p className="flex items-baseline justify-between gap-2 text-[11px] text-foreground-muted">
              <span>Progresso</span>
              <span className="font-mono tabular-nums">
                <span className={owned ? "text-foreground" : undefined}>{owned}</span>/{total}
              </span>
            </p>
            <ProgressBar
              value={percent}
              label={`Carte possedute di ${displayName(expansion)}`}
              tone={percent >= 100 ? "success" : "accent"}
            />
          </div>
        )}
      </div>
    </>
  );
}

const TILE =
  "group flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-3 text-left shadow-xs transition-[border-color,background-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-elevated hover:shadow-md";

export function ExpansionTile({
  expansion,
  href,
  owned,
  lang = "en",
  className = "",
}: {
  expansion: Expansion;
  /** Catalogo dell'espansione: lingua del nome originale sotto quello inglese. */
  lang?: CatalogLanguage;
  href?: string;
  /** Carte dell'espansione in "Le mie carte": mostra l'avanzamento. */
  owned?: number;
  /** Larghezza fissa per i caroselli orizzontali. */
  className?: string;
}) {
  if (href) {
    return (
      <Link href={href} className={cn(TILE, "w-full", className)}>
        <ExpansionTileContent expansion={expansion} owned={owned} lang={lang} />
      </Link>
    );
  }

  return (
    <div className={cn(TILE, "w-44 shrink-0 sm:w-52", className)}>
      <ExpansionTileContent expansion={expansion} owned={owned} lang={lang} />
    </div>
  );
}
