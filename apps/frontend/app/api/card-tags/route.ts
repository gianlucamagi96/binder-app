import { NextResponse } from "next/server";
import { authFetchJson } from "@/lib/server-auth-fetch";

// I tag personali dell'utente, con il numero di carte: per i suggerimenti.
export async function GET() {
  const { status, data } = await authFetchJson("/card-tags");
  return NextResponse.json(data, { status });
}
