"use client";

import { motion, useReducedMotion } from "framer-motion";
import { SPRING } from "@/lib/motion";
import type { BinderListItem } from "@/lib/binders";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { showImageFallback } from "@/lib/card-display";

const TYPE_LABELS: Record<BinderListItem["type"], string> = {
  GAME: "Gioco",
  EXPANSION: "Espansione",
  ARTIST: "Artista",
  FREE: "Libero",
  COLLECTION: "Le mie carte",
};

function CoverPlaceholder({ rows, cols }: { rows: number; cols: number }) {
  const cellCount = Math.min(rows * cols, 9);
  const gridCols = Math.min(cols, 3);
  return (
    <div
      className="grid h-16 w-[4.5rem] gap-1"
      style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
      aria-hidden
    >
      {Array.from({ length: cellCount }).map((_, i) => (
        <div key={i} className="rounded-[3px] border border-border-strong/70 bg-surface-hover" />
      ))}
    </div>
  );
}

export function BinderTile({
  binder,
  onOpen,
  hidden,
}: {
  binder: BinderListItem;
  onOpen: () => void;
  hidden?: boolean;
}) {
  const coverSrc = binder.cover.image ?? binder.cover.logo;
  const reduceMotion = useReducedMotion();
  const completionPct =
    binder.completion !== null ? Math.round(binder.completion * 100) : null;

  return (
    <motion.div
      layoutId={`binder-card-${binder.id}`}
      transition={reduceMotion ? { duration: 0 } : SPRING.sheet}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      aria-label={`Apri ${binder.name}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      style={{ opacity: hidden ? 0 : 1 }}
      className="group flex cursor-pointer flex-col gap-3 overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface p-2.5 text-left shadow-xs transition-[border-color,box-shadow,transform,background-color] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-elevated hover:shadow-md"
    >
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[var(--radius-md)] bg-sunken">
        {coverSrc ? (
          <>
            {/* Alone con i colori della copertina: la carta sembra illuminata. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverSrc}
              alt=""
              onError={showImageFallback}
              aria-hidden
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full scale-125 object-cover opacity-35 blur-2xl saturate-150"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverSrc}
              alt=""
              onError={showImageFallback}
              loading="lazy"
              decoding="async"
              className="relative h-full w-full object-contain px-4 py-3 drop-shadow-[0_12px_18px_rgba(0,0,0,0.55)] transition-transform duration-200 ease-[var(--ease-out)] group-hover:-translate-y-1 group-hover:scale-[1.05] motion-reduce:transform-none"
            />
          </>
        ) : (
          <CoverPlaceholder rows={binder.rows} cols={binder.cols} />
        )}
      </div>
      <div className="flex flex-col gap-2 px-1 pb-1">
        <div className="flex flex-col items-start gap-1.5">
          <Badge>{TYPE_LABELS[binder.type]}</Badge>
          <p className="line-clamp-2 text-sm font-semibold leading-snug text-foreground" title={binder.name}>
            {binder.name}
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-foreground-muted">
          <span>
            {binder.totalPages} {binder.totalPages === 1 ? "pagina" : "pagine"} · {binder.rows}×
            {binder.cols}
          </span>
          {completionPct !== null && (
            <span className={completionPct >= 100 ? "text-success" : "text-foreground-secondary"}>
              {completionPct}%
            </span>
          )}
        </div>
        {completionPct !== null && (
          <ProgressBar
            value={completionPct}
            label={`Completamento ${binder.name}`}
            tone={completionPct >= 100 ? "success" : "accent"}
          />
        )}
      </div>
    </motion.div>
  );
}
