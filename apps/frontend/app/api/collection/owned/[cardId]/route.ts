import { NextResponse } from "next/server";
import { authFetchJson } from "@/lib/server-auth-fetch";

type Context = { params: Promise<{ cardId: string }> };

// "Ce l'ho" (PUT) e "Non ce l'ho" (DELETE) di una carta; GET ne legge lo stato.
async function forward(method: "GET" | "PUT" | "DELETE", { params }: Context) {
  const { cardId } = await params;
  const { status, data } = await authFetchJson(
    `/collection/owned/${encodeURIComponent(cardId)}`,
    { method },
  );
  return NextResponse.json(data, { status });
}

export const GET = (_request: Request, context: Context) => forward("GET", context);
export const PUT = (_request: Request, context: Context) => forward("PUT", context);
export const DELETE = (_request: Request, context: Context) => forward("DELETE", context);
