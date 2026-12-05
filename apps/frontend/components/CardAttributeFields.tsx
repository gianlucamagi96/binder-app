"use client";

import { Select } from "@/components/ui/Select";
import { CONDITION_OPTIONS, LANGUAGE_OPTIONS, VARIANT_OPTIONS } from "@/lib/card-attributes";

export type CardAttributes = { condition: string; language: string; variant: string };

const FIELDS = [
  { key: "condition", label: "Condizione", options: CONDITION_OPTIONS },
  { key: "language", label: "Lingua", options: LANGUAGE_OPTIONS },
  { key: "variant", label: "Variante", options: VARIANT_OPTIONS },
] as const;

export function CardAttributeFields({
  value,
  onChange,
}: {
  value: CardAttributes;
  onChange: (value: CardAttributes) => void;
}) {
  return (
    <>
      {FIELDS.map((field) => (
        <Select
          key={field.key}
          label={field.label}
          id={`card-${field.key}`}
          value={value[field.key]}
          onChange={(event) => onChange({ ...value, [field.key]: event.target.value })}
        >
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      ))}
    </>
  );
}
