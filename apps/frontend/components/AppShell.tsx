"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Camera, Menu, MessageCircle, Search } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { API_URL, type TcgGame } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { EASE_OUT_CSS, prefersReducedMotion } from "@/lib/motion";
import { usePersistentChoice } from "@/hooks/usePersistentChoice";
import { BrandLogo } from "@/components/BrandLogo";
import { CommandSearch } from "@/components/CommandSearch";
import { AppChat } from "@/components/AppChat";
import { Button } from "@/components/ui/Button";
import { SidebarNav } from "@/components/shell/SidebarNav";
import { UserMenu } from "@/components/shell/UserMenu";
import { MobileTabBar } from "@/components/shell/MobileTabBar";
import { MobileTopBar } from "@/components/shell/MobileTopBar";
import { parentHref } from "@/components/shell/nav";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [activeGame, setActiveGame] = useState<TcgGame | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [sidebar, setSidebar] = usePersistentChoice(
    "binder.sidebar",
    ["expanded", "collapsed"] as const,
    "expanded",
  );
  const collapsed = sidebar === "collapsed";

  // Pagine viste in questa sessione: con una precedente, "indietro" ci torna
  // (con scroll e filtri com'erano); aprendo un link diretto va alla pagina madre.
  const lastPath = useRef<string | null>(null);
  const hasHistory = useRef(false);
  useEffect(() => {
    if (lastPath.current !== null && lastPath.current !== pathname) hasHistory.current = true;
    lastPath.current = pathname;
  }, [pathname]);
  const parent = parentHref(pathname);

  // Cambio di pagina: la nuova entra con una dissolvenza breve. Web Animations
  // su <main> (sul compositor) invece di un template che rimonterebbe la
  // pagina; parte prima del paint, quindi niente frame "pieno" prima della
  // dissolvenza. Solo opacity: un transform su <main> diventerebbe il
  // riferimento dei position: fixed interni (pager mobile, overlay).
  const mainRef = useRef<HTMLElement>(null);
  const animatedPath = useRef(pathname);
  useLayoutEffect(() => {
    if (animatedPath.current === pathname) return;
    animatedPath.current = pathname;
    const main = mainRef.current;
    if (!main || prefersReducedMotion() || typeof main.animate !== "function") return;
    main.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 180, easing: EASE_OUT_CSS },
    );
  }, [pathname]);
  function handleBack() {
    if (hasHistory.current) router.back();
    else if (parent) router.push(parent);
  }

  useEffect(() => {
    if (!user?.activeTcgGameCode) {
      return;
    }
    let cancelled = false;
    fetch(`${API_URL}/tcg-games`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((games: TcgGame[]) => {
        if (!cancelled) {
          setActiveGame(games.find((g) => g.code === user.activeTcgGameCode) ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) setActiveGame(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.activeTcgGameCode]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen]);

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const gameName = user?.activeTcgGameCode ? activeGame : null;

  return (
    <div
      className="flex min-h-full flex-1 flex-col text-foreground-secondary"
      style={
        {
          "--sidebar-w": collapsed ? "var(--sidebar-collapsed)" : "var(--sidebar-expanded)",
        } as CSSProperties
      }
    >
      <a
        href="#main"
        className="sr-only z-[70] rounded-[var(--radius-md)] bg-accent px-4 py-2 text-sm font-medium text-accent-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Vai al contenuto
      </a>

      {/* Sidebar desktop */}
      <aside
        className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-w)] border-r border-border bg-background/95 lg:block"
        aria-label="Barra laterale"
      >
        <SidebarNav
          collapsed={collapsed}
          activeGame={gameName}
          onToggleCollapsed={() => setSidebar(collapsed ? "expanded" : "collapsed")}
        />
      </aside>

      {/* Drawer tablet / mobile */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" data-blocks-binder-keys>
          <div
            className="animate-fade-in absolute inset-0 bg-backdrop"
            onClick={() => setDrawerOpen(false)}
            aria-hidden
          />
          <aside
            ref={(node) => node?.focus()}
            tabIndex={-1}
            className="animate-drawer-in absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-border bg-background shadow-lg outline-none"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
            aria-label="Menu di navigazione"
          >
            <SidebarNav activeGame={gameName} onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div
        className={cn(
          // Niente transizione su padding/width: ogni frame rifarebbe il layout
          // dell'intera pagina. Il cambio di larghezza è istantaneo.
          "flex flex-1 flex-col lg:pl-[var(--sidebar-w)]",
          // L'assistente aperto occupa una colonna a destra: il contenuto si stringe.
          assistantOpen && "lg:pr-[var(--assistant-w)]",
        )}
      >
        {/* Su smartphone la pagina Cerca ha la sua barra, con il campo di ricerca vero. */}
        {pathname !== "/catalogo" && (
          <MobileTopBar
            onSearch={() => setSearchOpen(true)}
            onBack={parent ? handleBack : undefined}
          />
        )}
        <header
          className="sticky top-0 z-20 hidden border-b border-border/80 bg-background/80 backdrop-blur-xl md:block"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <div className="mx-auto flex h-[var(--topbar-h)] w-full max-w-[var(--content-max)] items-center gap-2 px-3 sm:px-6 lg:px-8 xl:px-10">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Apri il menu"
              aria-expanded={drawerOpen}
              className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-foreground-muted transition-colors hover:bg-surface-hover hover:text-foreground lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden />
            </button>
            <div className="lg:hidden">
              <BrandLogo size="sm" />
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Cerca carte ed espansioni (Ctrl+K)"
              className="ml-auto flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface/70 px-2.5 text-[13px] text-foreground-muted shadow-xs transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover hover:text-foreground sm:w-64 sm:px-3 lg:ml-0 lg:w-80"
            >
              <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
              <span className="hidden flex-1 truncate text-left sm:inline">
                Cerca carte, espansioni…
              </span>
              <kbd className="hidden rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground-muted md:inline">
                Ctrl K
              </kbd>
            </button>

            <div className="flex items-center gap-2 lg:ml-auto">
              {/* Sempre a portata ma non giallo: il giallo resta l'azione principale della pagina. */}
              <Button
                href="/scan"
                variant="secondary"
                size="sm"
                className={cn("hidden md:inline-flex", pathname === "/scan" && "md:hidden")}
              >
                <Camera className="h-4 w-4" aria-hidden />
                Scansiona
              </Button>
              <button
                type="button"
                onClick={() => setAssistantOpen((open) => !open)}
                aria-pressed={assistantOpen}
                aria-label={assistantOpen ? "Chiudi l'assistente" : "Apri l'assistente"}
                title="Assistente"
                className={cn(
                  "hidden h-9 items-center gap-2 rounded-[var(--radius-md)] border px-3 text-[13px] font-medium transition-colors duration-150 lg:inline-flex",
                  assistantOpen
                    ? "border-accent-text/40 bg-accent-soft text-accent-text"
                    : "border-border text-foreground-muted hover:bg-surface-hover hover:text-foreground",
                )}
              >
                <MessageCircle className="h-4 w-4" aria-hidden />
                Assistente
              </button>
              <UserMenu user={user} onLogout={handleLogout} />
            </div>
          </div>
        </header>

        <main
          ref={mainRef}
          id="main"
          className="flex flex-1 flex-col pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:pb-0"
        >
          {children}
        </main>
      </div>

      <MobileTabBar />

      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <AppChat open={assistantOpen} onOpenChange={setAssistantOpen} />
    </div>
  );
}
