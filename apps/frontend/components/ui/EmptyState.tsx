import type { ReactNode } from "react";
import { AlertCircle, Inbox } from "lucide-react";
import { cn } from "@/lib/cn";

type Props = {
  title: string;
  description?: string;
  action?: ReactNode;
  tone?: "empty" | "error";
  icon?: ReactNode;
  /** Senza contenitore e con meno spazio: per stati vuoti dentro una sezione. */
  compact?: boolean;
};

export function EmptyState({
  title,
  description,
  action,
  tone = "empty",
  icon,
  compact = false,
}: Props) {
  const defaultIcon =
    tone === "error" ? (
      <AlertCircle className="h-5 w-5" strokeWidth={1.75} aria-hidden />
    ) : (
      <Inbox className="h-5 w-5" strokeWidth={1.75} aria-hidden />
    );

  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cn(
        "flex flex-col items-center gap-4 text-center",
        compact
          ? "px-4 py-8"
          : "rounded-[var(--radius-xl)] border border-dashed border-border bg-surface/50 px-6 py-14 sm:py-16",
      )}
    >
      <div
        className={cn(
          "flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)] border",
          tone === "error"
            ? "border-danger/20 bg-danger-soft text-danger-foreground"
            : "border-border bg-surface-elevated text-foreground-secondary",
        )}
      >
        {icon ?? defaultIcon}
      </div>
      <div className="flex max-w-sm flex-col gap-1.5">
        <p
          className={cn(
            "text-[15px] font-semibold tracking-tight",
            tone === "error" ? "text-danger-foreground" : "text-foreground",
          )}
        >
          {title}
        </p>
        {description && (
          <p className="text-sm leading-relaxed text-foreground-muted">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
