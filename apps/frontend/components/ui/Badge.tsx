import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "ember" | "danger";

const TONES: Record<BadgeTone, string> = {
  neutral: "border-border bg-surface-hover/60 text-foreground-secondary",
  accent: "border-accent/25 bg-accent-soft text-accent-text",
  success: "border-success/25 bg-success-soft text-success",
  warning: "border-warning/25 bg-warning-soft text-warning",
  ember: "border-ember/25 bg-ember-soft text-ember",
  danger: "border-danger/25 bg-danger-soft text-danger-foreground",
};

export function Badge({
  children,
  tone = "neutral",
  mono = false,
  className,
  title,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  /** Solo per badge che mostrano un dato tecnico reale (%, conteggio). */
  mono?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full items-center gap-1 truncate rounded-[var(--radius-sm)] border px-1.5 py-px text-[11px] font-medium leading-[1.125rem]",
        mono && "font-mono tabular-nums",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
