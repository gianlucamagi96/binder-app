"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Riga che scorre in orizzontale. Da PC compaiono le frecce e una sfumatura
 * sul lato dove c'è altro da vedere; su touch si scorre col dito.
 */
export function ScrollRow({
  children,
  label,
  className,
}: {
  children: ReactNode;
  /** Nome della riga per le frecce, es. "espansioni". */
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    const max = node.scrollWidth - node.clientWidth;
    setEdges({ start: node.scrollLeft <= 4, end: node.scrollLeft >= max - 4 });
  }, []);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [update]);

  function scroll(direction: 1 | -1) {
    const node = ref.current;
    if (!node) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollBy({ left: direction * node.clientWidth * 0.85, behavior: reduce ? "auto" : "smooth" });
  }

  const arrow =
    "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border-strong bg-surface/95 text-foreground shadow-md backdrop-blur transition-[opacity,background-color] duration-150 hover:bg-surface-hover [@media(hover:hover)]:flex";

  return (
    <div className="relative">
      <div ref={ref} onScroll={update} className={cn("scroll-fade-x overflow-x-auto", className)}>
        {children}
      </div>
      <span
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0 hidden w-16 bg-gradient-to-r from-background to-transparent transition-opacity duration-200 [@media(hover:hover)]:block",
          edges.start && "opacity-0",
        )}
        aria-hidden
      />
      <span
        className={cn(
          "pointer-events-none absolute inset-y-0 right-0 hidden w-16 bg-gradient-to-l from-background to-transparent transition-opacity duration-200 [@media(hover:hover)]:block",
          edges.end && "opacity-0",
        )}
        aria-hidden
      />
      <button
        type="button"
        onClick={() => scroll(-1)}
        aria-label={`Scorri ${label} indietro`}
        className={cn(arrow, "-left-3", edges.start && "pointer-events-none opacity-0")}
        tabIndex={edges.start ? -1 : 0}
      >
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => scroll(1)}
        aria-label={`Scorri ${label} avanti`}
        className={cn(arrow, "-right-3", edges.end && "pointer-events-none opacity-0")}
        tabIndex={edges.end ? -1 : 0}
      >
        <ChevronRight className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}
