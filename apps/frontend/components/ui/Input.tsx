import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
  /** Icona a sinistra, dentro il campo. */
  leading?: ReactNode;
  /** Contenuto a destra, dentro il campo (es. pulsante "cancella"). */
  trailing?: ReactNode;
};

export const FIELD_CLASSES =
  "h-10 w-full rounded-[var(--radius-md)] border border-border bg-sunken px-3 text-sm text-foreground shadow-xs placeholder:text-foreground-muted transition-[border-color,box-shadow,background-color] duration-150 hover:border-border-strong focus-visible:border-accent focus-visible:bg-surface focus-visible:shadow-[0_0_0_3px_var(--color-accent-soft)] focus-visible:outline-none disabled:opacity-50";

export function Input({ label, hint, id, className = "", leading, trailing, ...props }: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-[13px] font-medium text-foreground-secondary">
          {label}
        </label>
      )}
      <div className="relative">
        {leading && (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-foreground-muted">
            {leading}
          </span>
        )}
        <input
          id={inputId}
          aria-describedby={hintId}
          className={cn(FIELD_CLASSES, Boolean(leading) && "pl-9", Boolean(trailing) && "pr-10", className)}
          {...props}
        />
        {trailing && (
          <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span>
        )}
      </div>
      {hint && (
        <p id={hintId} className="text-xs text-foreground-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
