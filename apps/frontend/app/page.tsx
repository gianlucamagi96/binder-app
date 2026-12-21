import Link from "next/link";
import { BookOpen, Camera, ChartPie, Sparkles } from "lucide-react";
import { API_URL } from "@/lib/auth";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/Button";
import { showImageFallback } from "@/lib/card-display";

type ShowcaseCard = { id: string; name: string; image: string | null };

// Carte vere dal catalogo (le stesse "in evidenza" dell'app), rilette ogni ora.
// Se il backend non risponde la pagina resta valida, solo senza la vetrina.
async function showcaseCards(): Promise<ShowcaseCard[]> {
  try {
    const res = await fetch(`${API_URL}/catalog/cards/featured?limit=12`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const cards = (await res.json()) as ShowcaseCard[];
    return cards.filter((card) => card.image).slice(0, 9);
  } catch {
    return [];
  }
}

const FEATURES = [
  {
    icon: BookOpen,
    title: "Sfogli come un album",
    text: "Pagine e tasche come il tuo raccoglitore, anche a doppia pagina.",
  },
  {
    icon: Camera,
    title: "Scansioni e inserisci",
    text: "Inquadri la carta con la fotocamera e finisce nel binder giusto.",
  },
  {
    icon: ChartPie,
    title: "Sai quanto vale",
    text: "Prezzi Cardmarket, doppioni e quanto manca a completare un set.",
  },
];

export default async function Home() {
  const cards = await showcaseCards();

  return (
    <div className="relative flex min-h-full flex-1 flex-col overflow-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] bg-[radial-gradient(ellipse_60%_60%_at_25%_0%,rgba(59,130,246,0.14),transparent)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-40 top-1/4 h-[36rem] w-[36rem] rounded-full bg-[radial-gradient(circle,rgba(234,166,24,0.10),transparent_65%)]"
        aria-hidden
      />

      <header
        className="relative z-10 flex w-full items-center justify-between px-4 py-5 sm:px-8 xl:px-10"
        style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))" }}
      >
        <BrandLogo href="/" size="md" />
        <div className="flex items-center gap-2">
          <Button href="/login" variant="ghost" size="sm">
            Accedi
          </Button>
          <Button href="/register" variant="ember" size="sm">
            Inizia
          </Button>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 items-center gap-12 px-4 pb-20 pt-6 sm:px-8 sm:pb-28 lg:grid-cols-[1.05fr_1fr] xl:px-10">
        <div className="flex flex-col items-start gap-6">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1 text-xs font-medium text-foreground-secondary">
            <Sparkles className="h-3.5 w-3.5 text-ember" aria-hidden />
            Collezione TCG
          </p>
          <h1 className="font-display text-5xl font-semibold leading-[1.02] tracking-[-0.04em] text-foreground sm:text-6xl md:text-7xl">
            Il tuo album di carte,
            <br />
            <span className="text-foreground-muted">sempre con te.</span>
          </h1>
          <p className="max-w-lg text-base leading-relaxed text-foreground-muted sm:text-lg">
            Organizza le tue carte Pokémon, sfoglia le pagine come un vero album e completa ogni
            espansione.
          </p>
          <div className="flex w-full flex-col gap-3 pt-1 sm:w-auto sm:flex-row sm:items-center">
            <Button href="/register" variant="ember" size="lg">
              Crea il tuo account
            </Button>
            <Button href="/login" variant="secondary" size="lg">
              Ho già un account
            </Button>
          </div>

          {cards.length >= 6 && (
            <div className="w-full pt-4 lg:hidden">
              <BinderShowcase cards={cards.slice(0, 6)} />
            </div>
          )}

          <ul className="grid w-full gap-4 pt-6 sm:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3 sm:flex-col sm:gap-2">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-accent-text">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-foreground">{title}</span>
                  <span className="text-xs leading-relaxed text-foreground-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>

          <p className="pt-2 text-xs text-foreground-muted">
            Già dentro?{" "}
            <Link href="/dashboard" className="font-medium text-accent-text hover:underline">
              Vai alla dashboard
            </Link>
          </p>
        </div>

        {cards.length >= 6 && (
          <div className="hidden lg:block">
            <BinderShowcase cards={cards} />
          </div>
        )}
      </main>
    </div>
  );
}

/** Una pagina di binder con carte vere che si posano una alla volta. */
function BinderShowcase({ cards }: { cards: ShowcaseCard[] }) {
  return (
    <div className="relative mx-auto w-full max-w-sm sm:max-w-md lg:max-w-none" aria-hidden>
      <div className="animate-float-slow [perspective:1600px]">
        <div className="rounded-[1.5rem] border border-border-strong/60 bg-gradient-to-b from-surface-elevated to-surface p-3 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)] [transform:rotateX(8deg)_rotateY(-10deg)] sm:p-4">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {cards.map((card, index) => (
              <div
                key={card.id}
                className="animate-deal-in rounded-[0.6rem] bg-sunken p-1 shadow-sm ring-1 ring-white/5"
                style={{ animationDelay: `${150 + index * 90}ms` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={card.image!}
                  alt=""
                  onError={showImageFallback}
                  decoding="async"
                  className="aspect-[5/7] w-full rounded-[0.4rem] object-cover"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
