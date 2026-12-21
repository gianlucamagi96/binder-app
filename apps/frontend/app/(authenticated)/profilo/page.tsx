"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Camera, ChevronRight, Download, Heart, LogOut, Plug, Sparkles } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { API_URL, type TcgGame } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { PageContainer } from "@/components/PageContainer";
import { TcgGameIcon } from "@/components/TcgGameIcon";

const ROW =
  "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left text-[15px] text-foreground transition-colors hover:bg-surface-hover active:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none";

function RowContent({ icon, label, hint }: { icon: ReactNode; label: string; hint?: string }) {
  return (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-hover text-foreground-secondary [&_svg]:h-[18px] [&_svg]:w-[18px]">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{label}</span>
        {hint && <span className="truncate text-xs text-foreground-muted">{hint}</span>}
      </span>
    </>
  );
}

/** Profilo: chi sei, il gioco attivo e le azioni che su smartphone non hanno una scheda. */
export default function ProfilePage() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [game, setGame] = useState<TcgGame | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!user?.activeTcgGameCode) return;
    let cancelled = false;
    fetch(`${API_URL}/tcg-games`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((games: TcgGame[]) => {
        if (!cancelled) setGame(games.find((g) => g.code === user.activeTcgGameCode) ?? null);
      })
      .catch(() => {
        if (!cancelled) setGame(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.activeTcgGameCode]);

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
    router.push("/login");
  }

  return (
    <PageContainer narrow className="gap-6">
      <section className="flex flex-col items-center gap-3 pt-2 text-center">
        <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-border-strong bg-surface-hover text-2xl font-semibold text-foreground">
          {user?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            (user?.username?.[0]?.toUpperCase() ?? "?")
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="truncate font-display text-2xl font-semibold tracking-tight text-foreground">
            {user?.username ?? "Profilo"}
          </h1>
          {user?.email && <p className="truncate text-sm text-foreground-muted">{user.email}</p>}
        </div>
      </section>

      <section aria-labelledby="profile-game" className="flex flex-col gap-2">
        <h2 id="profile-game" className="eyebrow px-1">
          Gioco attivo
        </h2>
        <div className="overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface">
          <Link href="/tcg-picker" className={ROW}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center">
              {game ? (
                <TcgGameIcon icon={game.icon} name={game.name} className="h-7 w-5" />
              ) : (
                <Sparkles className="h-[18px] w-[18px] text-foreground-muted" aria-hidden />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{game?.name ?? "Scegli un gioco"}</span>
              <span className="truncate text-xs text-foreground-muted">Tocca per cambiarlo</span>
            </span>
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
          </Link>
        </div>
      </section>

      <section aria-labelledby="profile-tools" className="flex flex-col gap-2">
        <h2 id="profile-tools" className="eyebrow px-1">
          Strumenti
        </h2>
        <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface">
          <li>
            <Link href="/wishlist" className={ROW}>
              <RowContent icon={<Heart aria-hidden />} label="Wishlist" hint="Le carte che cerchi" />
              <ChevronRight className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
            </Link>
          </li>
          <li>
            <Link href="/scan" className={ROW}>
              <RowContent
                icon={<Camera aria-hidden />}
                label="Scansiona carte"
                hint="Riconosci le carte con la fotocamera"
              />
              <ChevronRight className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
            </Link>
          </li>
          <li>
            <Link href="/profilo/connettori" className={ROW}>
              <RowContent
                icon={<Plug aria-hidden />}
                label="Connettori AI"
                hint="Usa Binder da Claude, ChatGPT e altri assistenti"
              />
              <ChevronRight className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
            </Link>
          </li>
          <li>
            {/* Download diretto: non è una pagina da gestire con il router. */}
            <a href="/api/collection/export" className={ROW}>
              <RowContent
                icon={<Download aria-hidden />}
                label="Esporta la collezione"
                hint="File CSV con tutte le carte dei binder"
              />
            </a>
          </li>
        </ul>
      </section>

      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className={cn(
          ROW,
          "justify-center rounded-[var(--radius-xl)] border border-border bg-surface font-medium text-danger-foreground hover:bg-danger-soft disabled:opacity-60",
        )}
      >
        <LogOut className="h-4 w-4" aria-hidden />
        {loggingOut ? "Uscita…" : "Esci"}
      </button>
    </PageContainer>
  );
}
