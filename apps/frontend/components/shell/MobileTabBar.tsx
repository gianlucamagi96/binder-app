"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { MOBILE_TABS, isNavActive } from "@/components/shell/nav";

/**
 * Barra di navigazione inferiore su smartphone: una "pillola" sospesa sopra
 * il contenuto; la sezione attiva è evidenziata da un riquadro pieno.
 */
export function MobileTabBar() {
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 md:hidden"
      aria-label="Navigazione principale"
    >
      <ul className="mx-auto flex h-[4.25rem] max-w-md items-stretch gap-1 rounded-[1.75rem] border border-border-strong/70 bg-surface/90 p-1.5 shadow-lg backdrop-blur-xl">
        {MOBILE_TABS.map(({ href, label, icon: Icon, featured }) => {
          const active = isNavActive(pathname, href);
          if (featured) {
            return (
              <li key={href} className="flex min-w-0 flex-1 items-center justify-center">
                <Link
                  href={href}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  className="flex h-[3.25rem] w-[3.25rem] items-center justify-center rounded-full bg-ember text-ember-foreground shadow-md transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <Icon className="h-6 w-6" strokeWidth={2} aria-hidden />
                </Link>
              </li>
            );
          }
          return (
            <li key={href} className="flex min-w-0 flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[1.375rem] text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text",
                  active
                    ? "bg-accent-soft text-accent-text"
                    : "text-foreground-muted active:bg-surface-hover",
                )}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.1 : 1.75} aria-hidden />
                <span className="max-w-full truncate px-0.5">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
