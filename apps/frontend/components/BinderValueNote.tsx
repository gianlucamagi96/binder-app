"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { euro, fetchCollectionSummary, type BinderValue } from "@/lib/collection";

// `version` cambia quando cambia il contenuto del binder e fa ricalcolare.
export function BinderValueNote({ binderId, version }: { binderId: string; version: string }) {
  const [binder, setBinder] = useState<BinderValue | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCollectionSummary()
      .then((summary) => {
        if (!cancelled) setBinder(summary.binders.find((b) => b.id === binderId) ?? null);
      })
      .catch(() => {
        if (!cancelled) setBinder(null);
      });
    return () => {
      cancelled = true;
    };
  }, [binderId, version]);

  if (!binder || binder.id !== binderId) return null;

  return (
    <Link href="/collezione" className="w-fit text-sm text-foreground-muted hover:underline">
      Valore stimato <span className="font-mono text-foreground">{euro.format(binder.value)}</span>
      {binder.checklist && (
        <>
          {" "}
          · {binder.checklist.owned}/{binder.checklist.total} carte · per completarlo circa{" "}
          <span className="font-mono text-foreground">
            {euro.format(binder.checklist.missingCost)}
          </span>
        </>
      )}
    </Link>
  );
}
