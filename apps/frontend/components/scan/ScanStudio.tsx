"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2 } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/PageContainer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { LiveCamera } from "@/components/scan/LiveCamera";
import { ScanReview, type ReviewDetection } from "@/components/scan/ScanReview";
import { addCardToBinder, type BinderListItem } from "@/lib/binders";
import { listCompatibleBinders } from "@/lib/scan/compatible-binders";
import { cropBoxUrl } from "@/lib/scan/prepare-photo";
import { ScanRequestError, submitScan } from "@/lib/scan/scan-api";
import { writeScanSeed } from "@/lib/scan/scan-seed";
import { addManyToWishlist, fetchWishlists, type WishlistSummary } from "@/lib/wishlist";

type Step = "capture" | "analyzing" | "review" | "empty" | "done";

type SaveResult = {
  kind: "binder" | "wishlist";
  targetId: string;
  targetName: string;
  added: number;
  failed: string[];
  /** Avvisi non bloccanti (es. carte già presenti). */
  notes?: string[];
};

export function ScanStudio() {
  const router = useRouter();
  const urlsRef = useRef<string[]>([]);

  const [step, setStep] = useState<Step>("capture");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [detections, setDetections] = useState<ReviewDetection[]>([]);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [binders, setBinders] = useState<BinderListItem[]>([]);
  const [bindersLoading, setBindersLoading] = useState(false);
  const [bindersError, setBindersError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [wishlists, setWishlists] = useState<WishlistSummary[]>([]);
  const [wishlistsLoading, setWishlistsLoading] = useState(false);
  const [wishlistsError, setWishlistsError] = useState<string | null>(null);
  const [wishlistPickerOpen, setWishlistPickerOpen] = useState(false);

  function trackUrl(url: string) {
    urlsRef.current.push(url);
    return url;
  }

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  async function analyze(photo: Blob) {
    setCaptureError(null);
    setFormatError(null);
    setPickerOpen(false);
    setSaveError(null);
    const url = trackUrl(URL.createObjectURL(photo));
    setPhotoUrl(url);
    setStep("analyzing");
    try {
      const scan = await submitScan(photo);
      if (scan.detections.length === 0) {
        setDetections([]);
        setStep("empty");
        return;
      }
      const next = await Promise.all(
        scan.detections.map(async (detection) => ({
          key: crypto.randomUUID(),
          box: detection.box,
          cropUrl: trackUrl(await cropBoxUrl(photo, detection.box)),
          ambiguous: detection.ambiguous,
          candidates: detection.candidates,
          selected: detection.candidates[0] ?? null,
          accepted: false,
          removed: false,
        })),
      );
      setDetections(next);
      setStep("review");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Identificazione non riuscita";
      if (error instanceof ScanRequestError && error.status === 422) {
        setFormatError(message);
      } else {
        setCaptureError(message);
      }
      setStep("capture");
    }
  }

  function kept() {
    return detections.filter((item) => item.accepted && !item.removed && item.selected);
  }

  async function openWishlistPicker() {
    setPickerOpen(false);
    setSaveError(null);
    setWishlistPickerOpen(true);
    setWishlistsError(null);
    setWishlistsLoading(true);
    try {
      const lists = await fetchWishlists();
      // Le liste da fiera prima: è lì che servono le carte viste a un banco.
      setWishlists([...lists].sort((a, b) => Number(b.type === "MARKET") - Number(a.type === "MARKET")));
    } catch {
      setWishlists([]);
      setWishlistsError("Non riesco a caricare le wishlist. Riprova.");
    } finally {
      setWishlistsLoading(false);
    }
  }

  async function saveWishlist(wishlistId: string) {
    const ids = kept()
      .map((item) => item.selected?.id)
      .filter((id): id is string => Boolean(id));
    if (!wishlistId || ids.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const outcome = await addManyToWishlist(wishlistId, ids);
      const already = outcome.total - outcome.added - outcome.excluded;
      setResult({
        kind: "wishlist",
        targetId: wishlistId,
        targetName: wishlists.find((list) => list.id === wishlistId)?.name ?? "Wishlist",
        added: outcome.added,
        failed: [],
        notes: [
          ...(already > 0 ? [`${already === 1 ? "1 carta era" : `${already} carte erano`} già nella lista.`] : []),
          ...(outcome.excluded > 0
            ? [`${outcome.excluded === 1 ? "1 carta non si può" : `${outcome.excluded} carte non si possono`} aggiungere (Pokémon TCG Pocket).`]
            : []),
        ],
      });
      setStep("done");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Salvataggio non riuscito");
    } finally {
      setSaving(false);
    }
  }

  async function openPicker() {
    setWishlistPickerOpen(false);
    setSaveError(null);
    setPickerOpen(true);
    setBindersError(null);
    setBindersLoading(true);
    try {
      const cards = kept().map((item) => ({ setId: item.selected?.set?.id ?? null }));
      setBinders(await listCompatibleBinders(cards));
    } catch {
      setBinders([]);
      setBindersError("Non riesco a caricare i binder. Puoi crearne uno nuovo.");
    } finally {
      setBindersLoading(false);
    }
  }

  function createBinder() {
    const cards = kept()
      .map((item) => item.selected)
      .filter((card): card is NonNullable<typeof card> => card !== null);
    if (cards.length === 0) return;
    writeScanSeed({
      suggestedName: `Scan ${new Date().toLocaleDateString("it-IT")}`,
      cards,
    });
    router.push("/binders/new");
  }

  async function saveBinder(binderId: string) {
    const chosen = kept();
    if (!binderId || chosen.length === 0) return;
    setSaving(true);
    setSaveError(null);
    const binder = binders.find((item) => item.id === binderId);
    const expandable =
      binder?.type === "FREE" || binder?.type === "GAME" || binder?.type === "COLLECTION";
    const failed: string[] = [];
    let added = 0;
    try {
      for (const item of chosen) {
        const card = item.selected;
        if (!card) continue;
        try {
          await addCardToBinder(binderId, card.id, { expandIfFull: expandable });
          added += 1;
        } catch (error) {
          failed.push(`${card.name}: ${error instanceof Error ? error.message : "inserimento non riuscito"}`);
        }
      }
      setResult({
        kind: "binder",
        targetId: binderId,
        targetName: binder?.name ?? "Binder",
        added,
        failed,
      });
      setStep("done");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Salvataggio non riuscito");
    } finally {
      setSaving(false);
    }
  }

  function retake() {
    setPhotoUrl(null);
    setDetections([]);
    setResult(null);
    setFormatError(null);
    setCaptureError(null);
    setPickerOpen(false);
    setWishlistPickerOpen(false);
    setStep("capture");
  }

  function closeCamera() {
    if (window.history.length > 1) router.back();
    else router.push("/dashboard");
  }

  return (
    <PageContainer className="gap-8">
      <PageHeader
        eyebrow="Fotocamera"
        title="Scansione"
        description={
          step === "review"
            ? "Tocca una carta per vederne i dettagli, poi conferma quella giusta."
            : "Inquadra una o più carte: le riconosco e le metti dove vuoi."
        }
        action={
          step !== "capture" && step !== "analyzing" ? (
            <Button variant="secondary" size="sm" onClick={retake}>
              <Camera className="h-4 w-4" aria-hidden />
              Nuova foto
            </Button>
          ) : undefined
        }
      />

      {step === "capture" && (
        <LiveCamera
          busy={false}
          notice={formatError ? `Risposta inattesa: ${formatError}` : captureError}
          onPhoto={(photo) => void analyze(photo)}
          onError={setCaptureError}
          onDismissNotice={() => {
            setFormatError(null);
            setCaptureError(null);
          }}
          onClose={closeCamera}
        />
      )}

      {step === "analyzing" && (
        <Panel elevated className="mx-auto flex w-full max-w-md flex-col items-center gap-4 p-4 text-center sm:p-6">
          {photoUrl && (
            <div className="relative w-full overflow-hidden rounded-[var(--radius-md)] bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl} alt="La foto scattata" className="max-h-[55dvh] w-full object-contain opacity-60" />
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="h-10 w-10 animate-spin text-white drop-shadow" aria-hidden />
              </div>
            </div>
          )}
          <p className="font-display text-lg font-semibold text-foreground" role="status">
            Riconosco le carte…
          </p>
          <p className="text-sm text-foreground-muted">Confronto arte e testo con il catalogo. Ci vuole qualche secondo.</p>
        </Panel>
      )}

      {step === "empty" && (
        <EmptyState
          title="Nessuna carta rilevata"
          description="Nella foto non ho trovato carte Pokémon. Avvicina una carta intera, con il nome leggibile, e riprova."
          action={
            <Button variant="ember" onClick={retake}>
              Nuova foto
            </Button>
          }
        />
      )}

      {step === "review" && photoUrl && (
        <ScanReview
          detections={detections}
          binders={binders}
          bindersLoading={bindersLoading}
          bindersError={bindersError}
          pickerOpen={pickerOpen}
          saving={saving}
          saveError={saveError}
          onChange={setDetections}
          onOpenPicker={() => void openPicker()}
          onClosePicker={() => setPickerOpen(false)}
          onSaveBinder={(binderId) => void saveBinder(binderId)}
          onCreateBinder={createBinder}
          wishlists={wishlists}
          wishlistsLoading={wishlistsLoading}
          wishlistsError={wishlistsError}
          wishlistPickerOpen={wishlistPickerOpen}
          onOpenWishlistPicker={() => void openWishlistPicker()}
          onCloseWishlistPicker={() => setWishlistPickerOpen(false)}
          onSaveWishlist={(wishlistId) => void saveWishlist(wishlistId)}
        />
      )}

      {step === "done" && result && (
        <Panel elevated className="mx-auto flex w-full max-w-lg flex-col gap-4 px-6 py-10">
          <h2 className="font-display text-2xl font-semibold text-foreground">
            {result.added === 0
              ? "Nessuna carta inserita"
              : result.added === 1
                ? `1 carta in ${result.targetName}`
                : `${result.added} carte in ${result.targetName}`}
          </h2>
          {result.notes && result.notes.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm text-foreground-muted">
              {result.notes.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          {result.failed.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm text-danger-foreground">
              {result.failed.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              href={result.kind === "binder" ? `/binders/${result.targetId}` : `/wishlist/${result.targetId}`}
              variant="ember"
            >
              {result.kind === "binder" ? "Apri binder" : "Apri wishlist"}
            </Button>
            <Button variant="secondary" onClick={retake}>
              Nuova scansione
            </Button>
          </div>
        </Panel>
      )}
    </PageContainer>
  );
}
