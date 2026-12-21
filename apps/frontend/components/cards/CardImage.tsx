"use client";

import { useCallback, useState } from "react";
import { ImageOff } from "lucide-react";
import { cardImageSources, splitImageFallback } from "@/lib/card-display";
import { cn } from "@/lib/cn";

/**
 * Immagine di una carta in proporzione 5:7: caricamento lazy, dissolvenza
 * all'arrivo, placeholder con il nome se l'immagine manca o non si carica.
 * Se `src` non si carica si prova `fallbackSrc` o, in sua assenza, il ripiego
 * accodato all'URL ("#fallback=…"), una volta sola.
 */
export function CardImage({
  src,
  fallbackSrc = null,
  onFallback,
  name,
  sizes = "(min-width: 1024px) 12rem, (min-width: 640px) 10rem, 45vw",
  priority = false,
  className,
}: {
  src: string | null;
  fallbackSrc?: string | null;
  /** Chiamata quando si passa al ripiego. */
  onFallback?: () => void;
  name: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  const [fallbackOf, setFallbackOf] = useState<string | null>(null);
  const usingFallback = fallbackOf !== null && fallbackOf === src;
  const fallback = fallbackSrc ?? splitImageFallback(src).fallback;
  const sources = cardImageSources(usingFallback ? fallback : src);
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");

  function handleError() {
    if (!usingFallback && fallback && fallback !== src) {
      setFallbackOf(src);
      setStatus("loading");
      onFallback?.();
      return;
    }
    setStatus("failed");
  }

  // Immagini già in cache possono completare prima dell'idratazione.
  const imgRef = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth > 0) setStatus("loaded");
  }, []);

  if (!sources || status === "failed") {
    // Molte carte (soprattutto giapponesi) non hanno ancora una scansione:
    // la carta resta utilizzabile, qui si dice solo che manca l'immagine.
    return (
      <div className={cn("h-full w-full bg-sunken p-[6%]", className)}>
        <div
          role="img"
          aria-label={`${name}: immagine non disponibile`}
          className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-[4%/3%] border border-dashed border-border-strong/70 px-3 text-center"
        >
          <ImageOff className="h-5 w-5 text-foreground-muted/70" strokeWidth={1.5} aria-hidden />
          <span className="line-clamp-3 text-[11px] font-medium text-foreground-secondary">
            {name}
          </span>
          <span className="text-[10px] leading-tight text-foreground-muted">
            {sources ? "Immagine non caricata" : "Immagine non ancora disponibile"}
          </span>
        </div>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={sources.src}
      ref={imgRef}
      src={sources.src}
      srcSet={sources.srcSet}
      sizes={sources.srcSet ? sizes : undefined}
      alt={name}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      draggable={false}
      onLoad={() => setStatus("loaded")}
      onError={handleError}
      className={cn(
        "h-full w-full object-contain transition-opacity duration-200",
        status === "loaded" ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}
