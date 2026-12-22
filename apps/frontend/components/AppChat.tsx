"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowUp,
  Check,
  MessageCircle,
  RotateCcw,
  Sparkles,
  SquarePen,
  X,
} from "lucide-react";
import { displayName, type FeaturedCard } from "@/lib/catalog";
import { cardNumber, hasRarity, rarityTone } from "@/lib/card-display";
import { CardImage } from "@/components/cards/CardImage";
import { CardDetailModal, type CardDetailAction } from "@/components/CardDetailModal";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { useHideOnScroll } from "@/hooks/useHideOnScroll";

type PendingAction = {
  op: "add" | "remove";
  targetType: "binder" | "wishlist";
  targetId: string;
  targetName: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  cards?: FeaturedCard[];
  pending?: PendingAction | null;
  /** Carte su cui l'azione proposta è già stata eseguita. */
  applied?: string[];
  /** Risposta mancata: il messaggio da rimandare con "Riprova". */
  retry?: string;
};

const STORAGE_KEY = "binder-chat-v1";

const SUGGESTIONS = [
  "Cerca Charizard ex di Obsidian Flames",
  "Carte di Pikachu illustrate da Kanda",
  "Crea una wishlist per la fiera",
  "Crea un binder per le carte di Eevee",
];

/**
 * Assistente. Su smartphone occupa lo schermo, come un'app di messaggi, e
 * segue la tastiera; su tablet è un pannello sospeso in basso a destra; da
 * desktop (lg) è una barra laterale destra a tutta altezza, e la shell
 * stringe il contenuto per farle spazio (vedi `--assistant-w`).
 */
export function AppChat({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const setOpen = onOpenChange;
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(loadMessages);
  const [detail, setDetail] = useState<{ card: FeaturedCard; action?: CardDetailAction } | null>(null);
  const launcherHidden = useHideOnScroll();
  const viewport = usePhoneViewport(open);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const started = messages.some((message) => message.role === "user");

  // La conversazione resta finché la scheda è aperta, anche ricaricando.
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // Spazio pieno o storage disattivato: la chat funziona lo stesso.
    }
  }, [messages]);

  // Sempre in fondo all'ultimo messaggio (e all'indicatore di scrittura).
  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [open, messages.length, busy]);

  // Su desktop si scrive subito; su touch la tastiera non copre i suggerimenti.
  useEffect(() => {
    if (open && window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, [open]);

  function push(message: Omit<ChatMessage, "id">) {
    setMessages((current) => [...current, { ...message, id: crypto.randomUUID() }]);
  }

  async function send(text: string, retryOf?: string) {
    const message = text.trim();
    if (!message || busy) return;
    const history = messages
      .filter((item) => item.id !== retryOf && !item.retry && item.content)
      .filter((item, index, list) => !(retryOf && index === list.length - 1 && item.role === "user"))
      .slice(-8)
      .map((item) => ({ role: item.role, content: item.content }));
    if (retryOf) {
      setMessages((current) => current.filter((item) => item.id !== retryOf));
    } else {
      push({ role: "user", content: message });
      setDraft("");
      resizeInput(inputRef.current, "");
    }
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message ?? "L'assistente non risponde.");
      push({
        role: "assistant",
        content: data?.reply ?? "",
        cards: data?.cards ?? [],
        pending: data?.pending ?? null,
      });
    } catch (error) {
      push({
        role: "assistant",
        content: error instanceof Error ? error.message : "L'assistente non risponde.",
        retry: message,
      });
    } finally {
      setBusy(false);
    }
  }

  async function apply(messageId: string, pending: PendingAction, card: FeaturedCard) {
    setDetail(null);
    setBusy(true);
    try {
      const res = await fetch("/api/chat/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: pending.op,
          targetType: pending.targetType,
          targetId: pending.targetId,
          cardId: card.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message ?? "Operazione non riuscita");
      setMessages((current) => [
        ...current.map((item) =>
          item.id === messageId ? { ...item, applied: [...(item.applied ?? []), card.id] } : item,
        ),
        { id: crypto.randomUUID(), role: "assistant", content: data?.reply ?? "Fatto." },
      ]);
    } catch (error) {
      push({
        role: "assistant",
        content: error instanceof Error ? error.message : "Operazione non riuscita",
      });
    } finally {
      setBusy(false);
    }
  }

  function openCard(message: ChatMessage, card: FeaturedCard) {
    const pending = message.pending;
    const done = message.applied?.includes(card.id);
    setDetail({
      card,
      action:
        pending && !done
          ? {
              label: `${pending.op === "add" ? "Aggiungi a" : "Togli da"} «${pending.targetName}»`,
              hint: pending.targetType === "binder" ? "Binder proposto dall'assistente." : "Wishlist proposta dall'assistente.",
              onClick: () => void apply(message.id, pending, card),
            }
          : undefined,
    });
  }

  function reset() {
    setMessages([welcome()]);
    setDraft("");
    resizeInput(inputRef.current, "");
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(draft);
    }
  }

  return (
    <>
      {open && (
        <aside
          aria-label="Assistente"
          onKeyDown={(event) => {
            if (event.key === "Escape" && !detail) setOpen(false);
          }}
          style={viewport ? { top: viewport.top, height: viewport.height } : undefined}
          className={cn(
            // Smartphone: a tutto schermo, sopra la barra delle schede.
            "fixed inset-x-0 top-0 z-50 flex h-[100dvh] flex-col overflow-hidden bg-background",
            // Tablet: pannello sospeso.
            "md:inset-x-auto md:bottom-6 md:right-4 md:top-auto md:z-40 md:h-[min(36rem,75dvh)] md:w-[24rem] md:rounded-[var(--radius-lg)] md:border md:border-border md:bg-surface md:shadow-lg",
            // Desktop: barra laterale destra, sotto la quale il contenuto non scorre.
            "lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[var(--assistant-w)] lg:rounded-none lg:border-y-0 lg:border-r-0 lg:bg-background lg:shadow-none",
          )}
        >
          <header
            className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-2.5 lg:h-[var(--topbar-h)] lg:py-0"
            style={viewport ? { paddingTop: "max(0.625rem, env(safe-area-inset-top))" } : undefined}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
              <Sparkles className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-semibold leading-tight text-foreground">Assistente</p>
              <p className="truncate text-[11px] text-foreground-muted">
                {busy ? "Sta scrivendo…" : "Carte, binder e wishlist"}
              </p>
            </div>
            {started && (
              <HeaderButton label="Nuova conversazione" onClick={reset}>
                <SquarePen className="h-4 w-4" aria-hidden />
              </HeaderButton>
            )}
            <HeaderButton label="Chiudi l'assistente" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" aria-hidden />
            </HeaderButton>
          </header>

          <div className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4" aria-live="polite">
            {messages.map((message) => (
              <MessageView
                key={message.id}
                message={message}
                busy={busy}
                onOpenCard={(card) => openCard(message, card)}
                onApply={(card) => message.pending && void apply(message.id, message.pending, card)}
                onRetry={() => message.retry && void send(message.retry, message.id)}
              />
            ))}

            {!started && (
              <div className="mt-1 flex flex-col gap-2">
                <p className="px-1 text-xs font-medium text-foreground-muted">Prova a chiedere</p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      disabled={busy}
                      onClick={() => void send(suggestion)}
                      className="rounded-full border border-border bg-surface px-3 py-1.5 text-left text-[13px] text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground disabled:opacity-50"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {busy && <TypingIndicator />}
            <div ref={endRef} />
          </div>

          <form
            className="flex shrink-0 items-end gap-2 border-t border-border bg-background/95 p-2.5 md:bg-transparent"
            style={viewport && !viewport.keyboard ? { paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" } : undefined}
            onSubmit={(event) => {
              event.preventDefault();
              void send(draft);
            }}
          >
            <textarea
              ref={inputRef}
              rows={1}
              aria-label="Messaggio per l'assistente"
              value={draft}
              enterKeyHint="send"
              onChange={(event) => {
                setDraft(event.target.value);
                resizeInput(event.target, event.target.value);
              }}
              onKeyDown={onKeyDown}
              placeholder="Chiedi una carta, un binder, una wishlist…"
              className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[1.375rem] border border-border bg-surface px-4 py-[0.6875rem] text-[15px] leading-snug text-foreground outline-none placeholder:text-foreground-muted focus-visible:border-accent md:text-sm"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="Invia"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ember text-ember-foreground transition-opacity disabled:opacity-40"
            >
              <ArrowUp className="h-5 w-5" aria-hidden />
            </button>
          </form>
        </aside>
      )}

      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          aria-label="Apri assistente"
          title="Assistente"
          // Neutro e non giallo: non compete con l'azione principale della
          // pagina, e si fa da parte mentre si scorre per non coprire le carte.
          className={cn(
            "fixed bottom-[calc(6.25rem+var(--fab-lift,0rem)+env(safe-area-inset-bottom))] right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface/90 text-foreground shadow-lg backdrop-blur transition-[opacity,transform] duration-200 hover:bg-surface-hover md:bottom-6 lg:hidden",
            launcherHidden && "pointer-events-none translate-y-4 opacity-0",
          )}
        >
          <MessageCircle className="h-5 w-5" aria-hidden />
        </button>
      )}

      {detail && (
        <CardDetailModal card={detail.card} primaryAction={detail.action} onClose={() => setDetail(null)} />
      )}
    </>
  );
}

function MessageView({
  message,
  busy,
  onOpenCard,
  onApply,
  onRetry,
}: {
  message: ChatMessage;
  busy: boolean;
  onOpenCard: (card: FeaturedCard) => void;
  onApply: (card: FeaturedCard) => void;
  onRetry: () => void;
}) {
  if (message.role === "user") {
    return (
      <p className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-[1.125rem] rounded-br-md bg-accent px-3.5 py-2 text-[15px] leading-snug text-accent-foreground md:text-sm">
        {message.content}
      </p>
    );
  }

  const cards = message.cards ?? [];
  const pending = message.pending;
  return (
    <div className="flex max-w-[92%] flex-col gap-2">
      {message.content && (
        <div
          className={cn(
            "w-fit whitespace-pre-wrap break-words rounded-[1.125rem] rounded-bl-md px-3.5 py-2 text-[15px] leading-snug md:text-sm",
            message.retry
              ? "border border-danger/25 bg-danger-soft text-danger-foreground"
              : "bg-surface-hover text-foreground-secondary",
          )}
        >
          {message.retry && <AlertCircle className="mr-1.5 inline h-4 w-4 -translate-y-px" aria-hidden />}
          {message.content}
        </div>
      )}
      {message.retry && (
        <button
          type="button"
          disabled={busy}
          onClick={onRetry}
          className="flex w-fit items-center gap-1.5 px-1 text-[13px] font-medium text-accent-text hover:underline disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          Riprova
        </button>
      )}
      {cards.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {cards.map((card) => (
            <ChatCard
              key={card.id}
              card={card}
              pending={pending ?? null}
              applied={message.applied?.includes(card.id) ?? false}
              busy={busy}
              onOpen={() => onOpenCard(card)}
              onApply={() => onApply(card)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Una carta proposta: si tocca per il dettaglio; con un'azione in sospeso, la si esegue da qui. */
function ChatCard({
  card,
  pending,
  applied,
  busy,
  onOpen,
  onApply,
}: {
  card: FeaturedCard;
  pending: PendingAction | null;
  applied: boolean;
  busy: boolean;
  onOpen: () => void;
  onApply: () => void;
}) {
  const number = cardNumber(card);
  const rarity = hasRarity(card.rarity) ? card.rarity : null;
  return (
    <li className="flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-1.5 pr-2">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className="card-radius relative aspect-[5/7] w-12 shrink-0 overflow-hidden bg-sunken">
          <CardImage src={card.image} name={displayName(card)} sizes="3rem" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="truncate text-sm font-semibold text-foreground">{displayName(card)}</p>
          <p className="truncate text-xs text-foreground-muted">
            {displayName(card.set)}
            {number ? ` · #${number}` : ""}
          </p>
          {rarity && (
            <Badge tone={rarityTone(rarity)} className="w-fit">
              {rarity}
            </Badge>
          )}
        </div>
      </button>
      {pending &&
        (applied ? (
          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-success">
            <Check className="h-4 w-4" aria-hidden />
            {pending.op === "add" ? "Aggiunta" : "Tolta"}
          </span>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={onApply}
            className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-hover disabled:opacity-50"
          >
            {pending.op === "add" ? "Aggiungi" : "Togli"}
          </button>
        ))}
    </li>
  );
}

function TypingIndicator() {
  return (
    <div className="flex w-fit items-center gap-1 rounded-[1.125rem] rounded-bl-md bg-surface-hover px-4 py-3" role="status">
      <span className="sr-only">L&apos;assistente sta scrivendo</span>
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-foreground-muted"
          style={{ animationDelay: `${delay}ms` }}
          aria-hidden
        />
      ))}
    </div>
  );
}

function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-foreground-muted hover:bg-surface-hover hover:text-foreground"
    >
      {children}
    </button>
  );
}

/**
 * Su smartphone la chat segue l'area visibile, così la tastiera non copre il
 * campo di scrittura (iOS non ridimensiona la pagina quando la apre), e la
 * pagina sotto non scorre. Altrove null: decidono le classi.
 */
function usePhoneViewport(open: boolean) {
  const [state, setState] = useState<{ top: number; height: number; keyboard: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    const phone = window.matchMedia("(max-width: 767px)");
    const vv = window.visualViewport;
    const root = document.documentElement;
    const previous = root.style.overflow;

    const update = () => {
      if (!phone.matches) {
        setState(null);
        root.style.overflow = previous;
        return;
      }
      root.style.overflow = "hidden";
      const height = vv?.height ?? window.innerHeight;
      setState({
        top: vv?.offsetTop ?? 0,
        height,
        keyboard: window.innerHeight - height > 120,
      });
    };

    const frame = requestAnimationFrame(update);
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    phone.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      phone.removeEventListener("change", update);
      root.style.overflow = previous;
    };
  }, [open]);

  return open ? state : null;
}

function resizeInput(element: HTMLTextAreaElement | null, value: string) {
  if (!element) return;
  element.style.height = "auto";
  if (value) element.style.height = `${Math.min(element.scrollHeight, 128)}px`;
}

function welcome(): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    content:
      "Ciao! Posso cercare carte, creare binder e wishlist, e aggiungere o togliere carte. Scrivimi cosa ti serve.",
  };
}

function loadMessages(): ChatMessage[] {
  if (typeof window === "undefined") return [welcome()];
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as ChatMessage[] | null;
    if (Array.isArray(saved) && saved.length > 0 && saved.every((item) => item && typeof item.id === "string")) {
      return saved;
    }
  } catch {
    // Dati vecchi o rovinati: si riparte.
  }
  return [welcome()];
}
