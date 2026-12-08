"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const MAX_TILT = 9; // gradi

/**
 * La carta si inclina seguendo il puntatore, con un riflesso che scorre come
 * su una holo. Solo con mouse o penna e senza "riduci movimento": sul touch
 * il gesto serve a scorrere la scheda.
 */
export function HoloCard({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const node = ref.current;
    if (!node || event.pointerType === "touch") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = node.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    node.style.setProperty("--tilt-x", `${(0.5 - y) * MAX_TILT * 2}deg`);
    node.style.setProperty("--tilt-y", `${(x - 0.5) * MAX_TILT * 2}deg`);
    node.style.setProperty("--glare-x", `${x * 100}%`);
    node.style.setProperty("--glare-y", `${y * 100}%`);
    node.dataset.active = "true";
  }

  function handleLeave() {
    const node = ref.current;
    if (!node) return;
    node.style.setProperty("--tilt-x", "0deg");
    node.style.setProperty("--tilt-y", "0deg");
    delete node.dataset.active;
  }

  return (
    <div className="[perspective:900px]">
      <div
        ref={ref}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        className={cn(
          "group/holo relative transition-transform duration-200 ease-out will-change-transform [transform:rotateX(var(--tilt-x,0deg))_rotateY(var(--tilt-y,0deg))] data-[active=true]:duration-75",
          className,
        )}
      >
        {children}
        <span
          className="holo-glare pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-data-[active=true]/holo:opacity-100"
          aria-hidden
        />
      </div>
    </div>
  );
}
