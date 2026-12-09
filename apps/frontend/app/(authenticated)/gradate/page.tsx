"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { COMPANIES, type GradingCompany } from "@/lib/graded";
import { PageContainer, PageHeader } from "@/components/PageContainer";
import { UnderlineTabs } from "@/components/ui/UnderlineTabs";
import { GradedDashboardView } from "@/components/graded/GradedDashboardView";
import { GradedCardView } from "@/components/graded/GradedCardView";
import { CertLookupView } from "@/components/graded/CertLookupView";

type Tab = "panoramica" | "carta" | "certificato";

const TABS: { value: Tab; label: string }[] = [
  { value: "panoramica", label: "Panoramica" },
  { value: "carta", label: "Per carta" },
  { value: "certificato", label: "Certificato" },
];

function GradedPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const tabParam = params.get("tab");
  const tab: Tab = TABS.some((t) => t.value === tabParam) ? (tabParam as Tab) : "panoramica";
  const cardId = params.get("card") ?? "";
  const companyParam = params.get("company") as GradingCompany | null;
  const company: GradingCompany = companyParam && COMPANIES.includes(companyParam) ? companyParam : "PSA";
  const cert = params.get("cert") ?? "";

  function go(next: Record<string, string | null>) {
    const query = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) query.set(key, value);
      else query.delete(key);
    }
    router.push(`${pathname}?${query.toString()}`, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Mercato"
        title="Carte gradate"
        description="Prezzi richiesti su eBay per PSA, BGS, CGC, CCC e GRAAD, la population dei voti e la verifica dei certificati."
      />
      <UnderlineTabs label="Sezione" value={tab} onChange={(value) => go({ tab: value })} options={TABS} />

      {tab === "panoramica" && <GradedDashboardView onOpenCard={(id) => go({ tab: "carta", card: id })} />}
      {tab === "carta" && (
        <GradedCardView
          key={cardId}
          cardId={cardId}
          onSelectCard={(id) => go({ tab: "carta", card: id })}
          onCheckCert={(c) => go({ tab: "certificato", company: c, cert: null })}
        />
      )}
      {tab === "certificato" && (
        <CertLookupView
          key={`${company}-${cert}`}
          initialCompany={company}
          initialCert={cert}
          onSearch={(c, n) => go({ tab: "certificato", company: c, cert: n })}
          onOpenCard={(id) => go({ tab: "carta", card: id })}
        />
      )}
    </div>
  );
}

export default function GradatePage() {
  return (
    <PageContainer>
      <Suspense>
        <GradedPage />
      </Suspense>
    </PageContainer>
  );
}
