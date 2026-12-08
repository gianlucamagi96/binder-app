"use client";

import { Suspense } from "react";
import ExpansionDetailPage from "./ExpansionDetailClient";
import { PageContainer } from "@/components/PageContainer";
import { Skeleton } from "@/components/ui/Skeleton";
import { CardGridSkeleton } from "@/components/cards/CardGrid";

function ExpansionDetailFallback() {
  return (
    <PageContainer className="gap-6">
      <Skeleton className="h-4 w-48" />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
        <Skeleton className="h-24 w-48" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <CardGridSkeleton count={18} />
    </PageContainer>
  );
}

export default function ExpansionDetailRoute() {
  return (
    <Suspense fallback={<ExpansionDetailFallback />}>
      <ExpansionDetailPage />
    </Suspense>
  );
}
