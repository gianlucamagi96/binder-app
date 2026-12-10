import { cn } from "@/lib/cn";

/** Barra di completamento 0–100, con semantica progressbar. */
export function ProgressBar({
  value,
  label,
  tone = "accent",
  className,
}: {
  value: number;
  label: string;
  tone?: "accent" | "success" | "ember";
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-hover", className)}
    >
      {/* Barra piena spostata a sinistra: si anima con transform, non con width
          (che ricalcola il layout a ogni frame). Il bordo destro resta arrotondato. */}
      <div
        className={cn(
          "h-full w-full rounded-full transition-transform duration-[var(--duration-slow)] ease-out",
          tone === "success" ? "bg-success" : tone === "ember" ? "bg-ember" : "bg-accent-text",
        )}
        style={{ transform: `translateX(${clamped - 100}%)` }}
      />
    </div>
  );
}
