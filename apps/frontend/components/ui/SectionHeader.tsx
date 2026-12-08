import type { ReactNode } from "react";

/** Titolo di sezione con conteggio e azione opzionali. */
export function SectionHeader({
  title,
  icon,
  count,
  description,
  action,
  id,
}: {
  title: string;
  icon?: ReactNode;
  count?: ReactNode;
  description?: string;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-center gap-2">
          {icon && (
            <span className="text-foreground-muted [&_svg]:h-4 [&_svg]:w-4" aria-hidden>
              {icon}
            </span>
          )}
          <h2 id={id} className="text-[15px] font-semibold tracking-tight text-foreground">
            {title}
          </h2>
          {count !== undefined && (
            <span className="font-mono text-xs tabular-nums text-foreground-muted">{count}</span>
          )}
        </div>
        {description && <p className="text-[13px] text-foreground-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}
