"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ActionMenuItem = {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
};

/** Menu a tendina ancorato a un pulsante icona (es. impostazioni). */
export function ActionMenu({
  label,
  icon,
  items,
}: {
  label: string;
  icon: ReactNode;
  items: ActionMenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function handleClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-foreground-muted shadow-xs transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground [&_svg]:h-4 [&_svg]:w-4"
      >
        {icon}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          className="animate-fade-in absolute right-0 top-12 z-40 flex min-w-52 flex-col rounded-[var(--radius-lg)] border border-border bg-surface-elevated p-1 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-left text-[13px] transition-colors disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4",
                item.tone === "danger"
                  ? "text-danger-foreground hover:bg-danger-soft"
                  : "text-foreground-secondary hover:bg-surface-hover hover:text-foreground",
              )}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
