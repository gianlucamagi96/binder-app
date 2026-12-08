"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, PanelLeftClose, PanelLeftOpen, Sparkles } from "lucide-react";
import type { TcgGame } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { BrandLogo } from "@/components/BrandLogo";
import { TcgGameIcon } from "@/components/TcgGameIcon";
import { NAV_SECTIONS, isNavActive } from "@/components/shell/nav";

/** Contenuto della sidebar, condiviso tra desktop e drawer mobile. */
export function SidebarNav({
  collapsed = false,
  activeGame,
  onToggleCollapsed,
  onNavigate,
}: {
  collapsed?: boolean;
  activeGame: TcgGame | null;
  onToggleCollapsed?: () => void;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex h-[var(--topbar-h)] shrink-0 items-center gap-2",
          collapsed ? "justify-center px-2" : "justify-between px-4",
        )}
      >
        <BrandLogo compact={collapsed} />
        {onToggleCollapsed && !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label="Comprimi la barra laterale"
            title="Comprimi la barra laterale"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-foreground-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      <nav aria-label="Principale" className="scroll-thin flex-1 overflow-y-auto px-2 pb-4 pt-2">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label} className="mb-4">
            {collapsed ? (
              <div className="mx-3 mb-2 h-px bg-border" aria-hidden />
            ) : (
              <p className="eyebrow mb-1.5 px-3">{section.label}</p>
            )}
            <ul className="flex flex-col gap-0.5">
              {section.items.map(({ href, label, icon: Icon }) => {
                const active = isNavActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? label : undefined}
                      className={cn(
                        "relative flex h-9 items-center gap-3 rounded-[var(--radius-md)] text-[13px] font-medium transition-colors duration-150",
                        collapsed ? "justify-center px-0" : "px-3",
                        active
                          ? "bg-surface-hover text-foreground"
                          : "text-foreground-muted hover:bg-surface-hover/60 hover:text-foreground",
                      )}
                    >
                      {active && (
                        <span
                          className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-accent-text"
                          aria-hidden
                        />
                      )}
                      <Icon
                        className={cn("h-[18px] w-[18px] shrink-0", active && "text-accent-text")}
                        strokeWidth={active ? 2 : 1.75}
                        aria-hidden
                      />
                      <span className={collapsed ? "sr-only" : "truncate"}>{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="flex shrink-0 flex-col gap-1 border-t border-border p-2">
        <Link
          href="/tcg-picker"
          onClick={onNavigate}
          title={collapsed ? "Cambia gioco" : undefined}
          className={cn(
            "group flex h-11 items-center gap-3 rounded-[var(--radius-md)] text-[13px] transition-colors hover:bg-surface-hover",
            collapsed ? "justify-center" : "px-3",
          )}
        >
          {activeGame ? (
            <TcgGameIcon icon={activeGame.icon} name={activeGame.name} className="h-6 w-[17px]" />
          ) : (
            <Sparkles className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
          )}
          <span className={collapsed ? "sr-only" : "flex min-w-0 flex-1 flex-col leading-tight"}>
            <span className="eyebrow text-[10px]">Gioco attivo</span>
            <span className="truncate font-medium text-foreground-secondary">
              {activeGame?.name ?? "Scegli gioco"}
            </span>
          </span>
          {!collapsed && (
            <ArrowLeftRight
              className="h-3.5 w-3.5 shrink-0 text-foreground-muted opacity-0 transition-opacity group-hover:opacity-100"
              aria-hidden
            />
          )}
        </Link>
        {onToggleCollapsed && collapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label="Espandi la barra laterale"
            title="Espandi la barra laterale"
            className="flex h-9 items-center justify-center rounded-[var(--radius-md)] text-foreground-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
