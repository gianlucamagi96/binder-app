import { NextResponse } from "next/server";
import { authFetchJson } from "@/lib/server-auth-fetch";

type Context = { params: Promise<{ cardId: string }> };

const path = (cardId: string) => `/card-tags/cards/${encodeURIComponent(cardId)}`;

// Tag personali di una carta: GET li legge, POST ne aggiunge uno ({ tag }),
// DELETE ne toglie uno (?tag=).
export async function GET(_request: Request, { params }: Context) {
  const { cardId } = await params;
  const { status, data } = await authFetchJson(path(cardId));
  return NextResponse.json(data, { status });
}

export async function POST(request: Request, { params }: Context) {
  const { cardId } = await params;
  const body = await request.json().catch(() => ({}));
  const { status, data } = await authFetchJson(path(cardId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tag: typeof body?.tag === "string" ? body.tag : "" }),
  });
  return NextResponse.json(data, { status });
}

export async function DELETE(request: Request, { params }: Context) {
  const { cardId } = await params;
  const tag = new URL(request.url).searchParams.get("tag") ?? "";
  const { status, data } = await authFetchJson(
    `${path(cardId)}?${new URLSearchParams({ tag })}`,
    { method: "DELETE" },
  );
  return NextResponse.json(data, { status });
}
