import { useId, type ReactNode, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { FIELD_CLASSES } from "@/components/ui/Input";

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  /** Etichetta solo per screen reader, quando il contesto la rende evidente. */
  srLabel?: boolean;
  /** Variante bassa per le toolbar. */
  compact?: boolean;
  children: ReactNode;
};

export function Select({
  label,
  srLabel = false,
  compact = false,
  id,
  className = "",
  children,
  ...props
}: Props) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className={srLabel ? "sr-only" : "text-[13px] font-medium text-foreground-secondary"}
        >
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          className={cn(
            FIELD_CLASSES,
            "cursor-pointer appearance-none truncate pr-9",
            compact && "!h-8 !w-auto !text-xs",
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-muted"
          aria-hidden
        />
      </div>
    </div>
  );
}
