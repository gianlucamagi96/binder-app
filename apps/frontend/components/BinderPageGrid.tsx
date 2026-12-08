import type { CSSProperties } from "react";
import type { BinderSlot, SlotOwnership } from "@/lib/binders";
import { slotState } from "@/lib/binders";
import type { SlotInsertAnimation } from "@/lib/slot-insert";
import { cn } from "@/lib/cn";
import { BinderSlotCell } from "@/components/BinderSlotCell";

export type SlotHighlight = "all" | "owned" | "missing";

/**
 * Una pagina del raccoglitore. `side` indica da che parte si trova il dorso
 * nella vista a doppia pagina, per ombreggiare il bordo interno.
 */
export function BinderPageGrid({
  cols,
  slots,
  onSlotClick,
  onAddToWishlist,
  wishlistPendingSlotId,
  insertAnimation,
  onInsertComplete,
  side = "single",
  highlight = "all",
  pageNumber,
  ownership,
}: {
  cols: number;
  slots: BinderSlot[];
  onSlotClick: (slot: BinderSlot) => void;
  onAddToWishlist?: (slot: BinderSlot) => void;
  wishlistPendingSlotId?: string | null;
  insertAnimation?: SlotInsertAnimation | null;
  onInsertComplete?: () => void;
  side?: "left" | "right" | "single";
  highlight?: SlotHighlight;
  pageNumber?: number;
  ownership?: SlotOwnership;
}) {
  const rows = Math.max(1, Math.ceil(slots.length / cols));

  return (
    <div
      className={cn(
        "binder-fit binder-page relative grid w-full gap-2 p-3 sm:gap-3 sm:p-4",
        side === "left" && "rounded-l-[var(--radius-xl)] rounded-r-md",
        side === "right" && "rounded-l-md rounded-r-[var(--radius-xl)]",
        side === "single" && "rounded-[var(--radius-xl)]",
      )}
      style={
        {
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          "--binder-cols": cols,
          "--binder-rows": rows,
        } as CSSProperties
      }
      aria-label={pageNumber ? `Pagina ${pageNumber}` : undefined}
      role={pageNumber ? "group" : undefined}
    >
      {side !== "single" && (
        <div
          className={cn(
            "pointer-events-none absolute inset-y-0 w-10",
            side === "left"
              ? "right-0 bg-gradient-to-l from-black/40 to-transparent"
              : "left-0 bg-gradient-to-r from-black/40 to-transparent",
          )}
          aria-hidden
        />
      )}
      {slots.map((slot) => {
        const state = slotState(slot);
        const dimmed =
          (highlight === "owned" && state !== "owned") ||
          (highlight === "missing" && state !== "missing");
        return (
          <BinderSlotCell
            key={slot.id}
            slot={slot}
            onClick={() => onSlotClick(slot)}
            onAddToWishlist={onAddToWishlist}
            wishlistPending={wishlistPendingSlotId === slot.id}
            insertAnimation={insertAnimation}
            onInsertComplete={
              insertAnimation?.slotId === slot.id ? onInsertComplete : undefined
            }
            dimmed={dimmed}
            ownership={ownership}
          />
        );
      })}
    </div>
  );
}
