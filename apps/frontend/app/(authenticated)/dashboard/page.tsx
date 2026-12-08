"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Camera, Layers, Plus, Sparkles } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { API_URL } from "@/lib/auth";
import type { Expansion, FeaturedCard } from "@/lib/catalog";
import { useGridDensity } from "@/hooks/usePersistentChoice";
import { ExpansionTile, ExpansionTileSkeleton } from "@/components/ExpansionTile";
import { Card } from "@/components/Card";
import { CardDetailModal } from "@/components/CardDetailModal";
import { CardGrid, CardGridSkeleton } from "@/components/cards/CardGrid";
import { HomeOverview } from "@/components/home/HomeOverview";
import { PageContainer, PageHeader } from "@/components/PageContainer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { Skeleton } from "@/components/ui/Skeleton";

type SectionState<T> =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: T[] };

function useCatalogSection<T>(path: string) {
  const [state, setState] = useState<SectionState<T>>({ status: "loading" });

  const load = useCallback(() => {
    setState({ status: "loading" });
    fetch(`${API_URL}${path}`)
      .then((res) => {
        if (!res.ok) throw new Error("request failed");
        return res.json();
      })
      .then((data: T[]) => setState({ status: "ready", data }))
      .catch(() => setState({ status: "error" }));
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return [state, load] as const;
}

const QUICK_ACTIONS = [
  {
    href: "/scan",
    icon: Camera,
    title: "Scansiona carte",
    description: "Riconosci le carte con la fotocamera e inseriscile in un binder.",
  },
  {
    href: "/catalogo",
    icon: Layers,
    title: "Sfoglia il catalogo",
    description: "Cerca tra tutte le carte e le espansioni disponibili.",
  },
  {
    href: "/binders/new",
    icon: Plus,
    title: "Nuovo binder",
    description: "Crea un raccoglitore per un set, un artista o libero.",
  },
] as const;

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const [density] = useGridDensity();
  const [selectedCard, setSelectedCard] = useState<FeaturedCard | null>(null);
  const [expansions, reloadExpansions] = useCatalogSection<Expansion>(
    "/catalog/expansions/recent?limit=10",
  );
  const [featuredCards, reloadFeaturedCards] = useCatalogSection<FeaturedCard>(
    "/catalog/cards/featured?limit=12",
  );

  if (loading) {
    return (
      <PageContainer className="gap-8">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[6.5rem] rounded-[var(--radius-lg)]" />
          ))}
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="gap-10">
      <PageHeader
        eyebrow="Home"
        title={`Ciao${user ? `, ${user.username}` : ""}`}
        description="Riprendi da dove eri rimasto."
        action={
          <Button href="/binders" variant="ember">
            <BookOpen className="h-4 w-4" aria-hidden />
            I miei binder
          </Button>
        }
      />

      <HomeOverview />

      <nav aria-label="Azioni rapide" className="grid gap-3 sm:grid-cols-3">
        {QUICK_ACTIONS.map(({ href, icon: Icon, title, description }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-start gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-xs transition-[border-color,background-color] duration-150 hover:border-border-strong hover:bg-surface-elevated"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border bg-sunken text-accent-text">
              <Icon className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                {title}
                <ArrowRight
                  className="h-3.5 w-3.5 -translate-x-1 opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0 group-hover:opacity-100"
                  aria-hidden
                />
              </span>
              <span className="text-[13px] leading-snug text-foreground-muted">{description}</span>
            </span>
          </Link>
        ))}
      </nav>

      <section className="flex flex-col gap-4" aria-labelledby="recent-expansions">
        <SectionHeader
          id="recent-expansions"
          icon={<Layers />}
          title="Ultime espansioni"
          action={
            <Link
              href="/catalogo"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-foreground-muted transition-colors hover:text-foreground"
            >
              Tutte le espansioni
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          }
        />

        {expansions.status === "loading" && (
          <div className="scroll-fade-x flex gap-3 overflow-x-auto pb-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="w-44 shrink-0 sm:w-52">
                <ExpansionTileSkeleton />
              </div>
            ))}
          </div>
        )}

        {expansions.status === "error" && (
          <EmptyState
            tone="error"
            title="Impossibile caricare le espansioni"
            action={
              <Button variant="secondary" onClick={reloadExpansions}>
                Riprova
              </Button>
            }
          />
        )}

        {expansions.status === "ready" && expansions.data.length === 0 && (
          <EmptyState compact title="Nessuna espansione disponibile al momento" />
        )}

        {expansions.status === "ready" && expansions.data.length > 0 && (
          <ScrollRow
            label="le espansioni"
            className="-mx-4 flex snap-x gap-3 px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
          >
            {expansions.data.map((expansion) => (
              <ExpansionTile
                key={expansion.id}
                expansion={expansion}
                href={`/catalogo/espansioni/${expansion.id}`}
                className="w-44 shrink-0 snap-start sm:w-52"
              />
            ))}
          </ScrollRow>
        )}
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="featured-cards">
        <SectionHeader id="featured-cards" icon={<Sparkles />} title="Carte in evidenza" />

        {featuredCards.status === "loading" && <CardGridSkeleton count={12} density={density} />}

        {featuredCards.status === "error" && (
          <EmptyState
            tone="error"
            title="Impossibile caricare le carte"
            action={
              <Button variant="secondary" onClick={reloadFeaturedCards}>
                Riprova
              </Button>
            }
          />
        )}

        {featuredCards.status === "ready" && featuredCards.data.length === 0 && (
          <EmptyState compact title="Nessuna carta in evidenza al momento" />
        )}

        {featuredCards.status === "ready" && featuredCards.data.length > 0 && (
          <CardGrid density={density}>
            {featuredCards.data.map((card) => (
              <Card framed key={card.id} card={card} onClick={() => setSelectedCard(card)} />
            ))}
          </CardGrid>
        )}
      </section>

      {selectedCard && (
        <CardDetailModal card={selectedCard} onClose={() => setSelectedCard(null)} />
      )}
    </PageContainer>
  );
}
