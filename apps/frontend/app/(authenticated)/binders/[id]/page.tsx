"use client";

import type { CSSProperties } from "react";
import { useParams, useRouter } from "next/navigation";
import { BinderWorkspace } from "@/components/binder/BinderWorkspace";
import { PageContainer } from "@/components/PageContainer";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";

export default function BinderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  return (
    <PageContainer
      className="gap-6"
      // Spazio verticale sopra le pagine, per farle stare nello schermo.
      style={{ "--binder-chrome": "23rem" } as CSSProperties}
    >
      <BinderWorkspace
        binderId={params.id}
        onDeleted={() => router.push("/binders")}
        lead={(name) => (
          <Breadcrumbs items={[{ label: "Binder", href: "/binders" }, { label: name ?? "Binder" }]} />
        )}
      />
    </PageContainer>
  );
}
