import Link from "next/link";
import { cn } from "@/lib/cn";

/** Marchio: tre carte a ventaglio, disegnate in SVG. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden className={cn("h-7 w-7 shrink-0", className)}>
      <rect x="3" y="6" width="13" height="18" rx="2.5" transform="rotate(-12 3 6)" fill="#2f3849" />
      <rect x="8" y="4.5" width="13" height="18" rx="2.5" fill="#2563eb" />
      <rect x="12.5" y="4" width="13" height="18" rx="2.5" transform="rotate(12 12.5 4)" fill="#e8a317" />
      <rect x="12.5" y="4" width="13" height="18" rx="2.5" transform="rotate(12 12.5 4)" stroke="#0a0d14" strokeWidth="1.25" />
    </svg>
  );
}

export function BrandLogo({
  href = "/dashboard",
  size = "md",
  compact = false,
}: {
  href?: string;
  size?: "sm" | "md" | "lg";
  /** Solo il marchio, senza testo (sidebar compatta). */
  compact?: boolean;
}) {
  const text = size === "lg" ? "text-2xl sm:text-3xl" : size === "sm" ? "text-base" : "text-[17px]";

  return (
    <Link
      href={href}
      aria-label={compact ? "Binder — Home" : undefined}
      className={cn(
        "inline-flex items-center gap-2 rounded-[var(--radius-md)] font-display font-semibold tracking-tight text-foreground",
        text,
      )}
    >
      <BrandMark className={size === "lg" ? "h-9 w-9" : undefined} />
      {!compact && <span>Binder</span>}
    </Link>
  );
}
