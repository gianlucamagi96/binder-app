"use client";

import { Grid3x3, LayoutGrid } from "lucide-react";
import type { GridDensity } from "@/hooks/usePersistentChoice";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

export function DensityToggle({
  value,
  onChange,
}: {
  value: GridDensity;
  onChange: (value: GridDensity) => void;
}) {
  return (
    <SegmentedControl
      label="Densità della griglia"
      size="sm"
      value={value}
      onChange={onChange}
      options={[
        { value: "comfortable", label: <LayoutGrid aria-hidden />, title: "Carte grandi" },
        { value: "compact", label: <Grid3x3 aria-hidden />, title: "Carte compatte" },
      ]}
    />
  );
}
