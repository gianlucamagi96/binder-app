import { NextResponse } from "next/server";
import { API_URL } from "@/lib/auth";
import { authFetch } from "@/lib/server-auth-fetch";

// Ricerca nel catalogo con la sessione dell'utente, così il backend usa anche
// i suoi tag personali. Senza sessione la stessa ricerca, anonima.
export async function GET(request: Request) {
  const query = new URL(request.url).search;
  const path = `/catalog/cards/search${query}`;
  const res = (await authFetch(path)) ?? (await fetch(`${API_URL}${path}`));
  const data = await res.json().catch(() => null);
  return NextResponse.json(data, { status: res.status });
}
