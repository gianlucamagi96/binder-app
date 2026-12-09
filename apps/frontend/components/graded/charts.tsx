"use client";

import { useId, useMemo, useRef, useState } from "react";
import { euro } from "@/lib/collection";

/** Colore dei segni: una sola tinta (validata sul fondo scuro dell'app, L 0.48–0.7, contrasto ≥ 3:1). */
export const MARK = "#5b8def";

const shortDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Barre orizzontali, una per categoria, valore in punta. La riga di testo
 * accanto porta già nome e valore: il grafico non nasconde nulla.
 */
export function HorizontalBars({
  rows,
  format = (value) => value.toLocaleString("it-IT"),
  label,
}: {
  rows: { key: string; label: string; value: number; detail?: string }[];
  format?: (value: number) => string;
  label: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="flex flex-col gap-2.5" aria-label={label}>
      {rows.map((row) => (
        <li
          key={row.key}
          tabIndex={0}
          title={row.detail ? `${row.label}: ${format(row.value)} · ${row.detail}` : undefined}
          className="group grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-[var(--radius-sm)] outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span className="truncate text-sm font-medium text-foreground-secondary">{row.label}</span>
          {/* La barra è in proporzione alla sua corsia: valore e dettaglio non vengono mai tagliati. */}
          <span className="flex min-w-0">
            <span
              className="h-3.5 rounded-r-[4px] transition-[filter] duration-150 group-hover:brightness-125 group-focus-visible:brightness-125"
              style={{ width: `${(row.value / max) * 100}%`, minWidth: row.value > 0 ? 4 : 0, background: MARK }}
              aria-hidden
            />
          </span>
          <span className="flex items-baseline justify-end gap-2 whitespace-nowrap">
            <span className="text-xs font-semibold tabular-nums text-foreground">{format(row.value)}</span>
            {row.detail && <span className="hidden text-xs text-foreground-muted sm:inline">{row.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Mini andamento in una cella: niente assi, solo la forma e l'ultimo valore accanto. */
export function Sparkline({ points, label }: { points: { day: string; median: number }[]; label: string }) {
  if (points.length < 2) return null;
  const w = 96;
  const h = 28;
  const values = points.map((p) => p.median);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${(i / (points.length - 1)) * (w - 4) + 2},${h - 3 - ((p.median - min) / span) * (h - 6)}`)
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="shrink-0">
      <path d={path} fill="none" stroke={MARK} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Andamento di una serie (mediana giornaliera): linea 2px, velatura al 10%,
 * mirino che segue il puntatore e si aggancia al giorno più vicino; da
 * tastiera le frecce spostano il giorno. Tabella dei valori a richiesta.
 */
export function PriceLine({ points, label }: { points: { day: string; median: number; count: number }[]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const gradientId = useId();
  const W = 640;
  const H = 200;
  const pad = { top: 12, right: 16, bottom: 26, left: 56 };

  const scale = useMemo(() => {
    const values = points.map((p) => p.median);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const margin = (hi - lo) * 0.15 || hi * 0.1 || 1;
    const min = Math.max(0, lo - margin);
    const max = hi + margin;
    const x = (i: number) =>
      pad.left + (points.length === 1 ? (W - pad.left - pad.right) / 2 : (i / (points.length - 1)) * (W - pad.left - pad.right));
    const y = (v: number) => pad.top + (1 - (v - min) / (max - min)) * (H - pad.top - pad.bottom);
    return { min, max, x, y };
  }, [points, pad.left, pad.right, pad.top, pad.bottom]);

  if (points.length === 0) return null;
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${scale.x(i)},${scale.y(p.median)}`).join(" ");
  const area = `${line} L${scale.x(points.length - 1)},${H - pad.bottom} L${scale.x(0)},${H - pad.bottom} Z`;
  const ticks = [scale.min, (scale.min + scale.max) / 2, scale.max];
  const last = points.length - 1;
  const shown = active ?? last;
  const point = points[shown];

  function pick(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const xInView = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(scale.x(i) - xInView) < Math.abs(scale.x(best) - xInView)) best = i;
    }
    setActive(best);
  }

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <figcaption className="text-xs text-foreground-muted">{label}</figcaption>
        {/* Lettura del giorno puntato (o dell'ultimo): il valore prima, la data dopo. */}
        <p className="text-right text-xs text-foreground-muted" aria-live="polite">
          <span className="text-sm font-semibold tabular-nums text-foreground">{euro.format(point.median)}</span>{" "}
          · {shortDate(point.day)} · {point.count} {point.count === 1 ? "inserzione" : "inserzioni"}
        </p>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-accent"
        role="img"
        aria-label={`${label}: da ${euro.format(points[0].median)} il ${shortDate(points[0].day)} a ${euro.format(points[last].median)} il ${shortDate(points[last].day)}`}
        tabIndex={0}
        onPointerMove={(event) => pick(event.clientX)}
        onPointerDown={(event) => pick(event.clientX)}
        onPointerLeave={() => setActive(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") setActive(Math.max(0, shown - 1));
          if (event.key === "ArrowRight") setActive(Math.min(last, shown + 1));
        }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={MARK} stopOpacity={0.1} />
            <stop offset="1" stopColor={MARK} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={W - pad.right} y1={scale.y(tick)} y2={scale.y(tick)} stroke="var(--color-border)" strokeWidth={1} />
            <text x={pad.left - 8} y={scale.y(tick)} dy="0.32em" textAnchor="end" className="fill-foreground-muted text-[11px] tabular-nums">
              {Math.round(tick).toLocaleString("it-IT")} €
            </text>
          </g>
        ))}
        <text x={scale.x(0)} y={H - 6} textAnchor="start" className="fill-foreground-muted text-[11px]">
          {shortDate(points[0].day)}
        </text>
        {points.length > 1 && (
          <text x={scale.x(last)} y={H - 6} textAnchor="end" className="fill-foreground-muted text-[11px]">
            {shortDate(points[last].day)}
          </text>
        )}
        {points.length > 1 && <path d={area} fill={`url(#${gradientId})`} />}
        {points.length > 1 && (
          <path d={line} fill="none" stroke={MARK} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {active !== null && (
          <line
            x1={scale.x(shown)}
            x2={scale.x(shown)}
            y1={pad.top}
            y2={H - pad.bottom}
            stroke="var(--color-border-strong)"
            strokeWidth={1}
          />
        )}
        <circle
          cx={scale.x(shown)}
          cy={scale.y(point.median)}
          r={4.5}
          fill={MARK}
          stroke="var(--color-surface)"
          strokeWidth={2}
        />
      </svg>
      <button
        type="button"
        onClick={() => setShowTable((open) => !open)}
        className="self-start text-xs font-medium text-accent-text hover:underline"
        aria-expanded={showTable}
      >
        {showTable ? "Nascondi i valori" : "Mostra i valori"}
      </button>
      {showTable && (
        <table className="w-full max-w-md text-left text-xs">
          <thead className="text-foreground-muted">
            <tr>
              <th className="py-1 font-medium">Giorno</th>
              <th className="py-1 text-right font-medium">Mediana</th>
              <th className="py-1 text-right font-medium">Inserzioni</th>
            </tr>
          </thead>
          <tbody className="tabular-nums text-foreground-secondary">
            {[...points].reverse().map((p) => (
              <tr key={p.day} className="border-t border-border">
                <td className="py-1">{shortDate(p.day)}</td>
                <td className="py-1 text-right">{euro.format(p.median)}</td>
                <td className="py-1 text-right">{p.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </figure>
  );
}
