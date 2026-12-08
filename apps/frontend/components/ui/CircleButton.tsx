import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const CIRCLE =
  "inline-flex shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,transform] duration-150 [&_svg]:shrink-0";

const SIZES = {
  md: "h-12 w-12 [&_svg]:h-5 [&_svg]:w-5",
  lg: "h-16 w-16 [&_svg]:h-6 [&_svg]:w-6",
};

/**
 * Pulsante tondo con icona (barra superiore su smartphone, azioni rapide).
 * Con `href` è un link (`download` per un file); `caption` aggiunge
 * un'etichetta sotto il cerchio, e allora il controllo è tutto il blocco.
 */
export function CircleButton({
  label,
  children,
  href,
  onClick,
  download = false,
  active = false,
  size = "md",
  caption,
  className,
}: {
  /** Nome accessibile; senza `caption` è anche il tooltip. */
  label: string;
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  download?: boolean;
  active?: boolean;
  size?: keyof typeof SIZES;
  caption?: string;
  className?: string;
}) {
  const circle = cn(
    CIRCLE,
    SIZES[size],
    active
      ? "border-accent-text/50 bg-accent-soft text-accent-text"
      : "border-border-strong bg-surface/70 text-foreground group-hover:bg-surface-hover group-active:scale-95",
  );
  const content = caption ? (
    <>
      <span className={circle} aria-hidden>
        {children}
      </span>
      <span className="text-xs font-medium leading-tight text-accent-text">{caption}</span>
    </>
  ) : (
    <span className={circle}>{children}</span>
  );
  const shared = {
    className: cn(
      "group inline-flex shrink-0 flex-col items-center gap-2 rounded-full text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text",
      caption && "w-20 rounded-[var(--radius-lg)]",
      className,
    ),
    "aria-label": caption ? undefined : label,
    title: caption ? undefined : label,
  };

  if (href && download) {
    return (
      <a href={href} {...shared}>
        {content}
      </a>
    );
  }
  if (href) {
    return (
      <Link href={href} aria-current={active ? "page" : undefined} {...shared}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} {...shared}>
      {content}
    </button>
  );
}
