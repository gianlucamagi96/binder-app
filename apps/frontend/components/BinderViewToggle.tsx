"use client";

import { LayoutGrid, Library } from "lucide-react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { BinderView } from "@/hooks/useBinderViewPreference";

export function BinderViewToggle({
  view,
  onChange,
}: {
  view: BinderView;
  onChange: (view: BinderView) => void;
}) {
  return (
    <SegmentedControl<BinderView>
      label="Tipo di vista"
      value={view}
      onChange={onChange}
      options={[
        {
          value: "grid",
          label: (
            <>
              <LayoutGrid aria-hidden />
              <span>Griglia</span>
            </>
          ),
        },
        {
          value: "library",
          label: (
            <>
              <Library aria-hidden />
              <span>Libreria</span>
            </>
          ),
        },
      ]}
    />
  );
}
