import { NextResponse } from "next/server";
import { authFetch } from "@/lib/server-auth-fetch";

export async function GET() {
  const res = await authFetch("/collection/export");
  if (!res?.ok) {
    return NextResponse.json({ message: "Esportazione non riuscita" }, { status: res?.status ?? 401 });
  }
  // Il BOM fa leggere correttamente gli accenti a Excel.
  return new NextResponse(`﻿${await res.text()}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="collezione.csv"',
    },
  });
}
