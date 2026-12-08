"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, LogOut } from "lucide-react";
import type { AuthUser } from "@/lib/auth";

export function UserMenu({ user, onLogout }: { user: AuthUser | null; onLogout: () => void }) {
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
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        aria-label="Menu utente"
        title={user?.username}
        className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-border bg-surface-hover text-[13px] font-semibold text-foreground transition-[border-color,transform] duration-150 hover:border-border-strong active:scale-95"
      >
        {user?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          (user?.username?.[0]?.toUpperCase() ?? "?")
        )}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className="animate-fade-in absolute right-0 top-11 z-40 flex w-60 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface-elevated p-1 shadow-lg"
        >
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-foreground">{user?.username}</p>
            <p className="truncate text-xs text-foreground-muted">{user?.email}</p>
          </div>
          <div className="my-1 h-px bg-border" />
          <Link
            href="/tcg-picker"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex h-9 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-[13px] text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden />
            Cambia gioco
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            className="flex h-9 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-left text-[13px] text-danger-foreground transition-colors hover:bg-danger-soft"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Esci
          </button>
        </div>
      )}
    </div>
  );
}
