import { NextRequest, NextResponse } from "next/server";
import { authFetchJson } from "@/lib/server-auth-fetch";

type Context = { params: Promise<{ id: string; itemId: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  const { id, itemId } = await params;
  const body = await request.json();
  const { status, data } = await authFetchJson(`/wishlists/${id}/items/${itemId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return NextResponse.json(data, { status });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id, itemId } = await params;
  const { status, data } = await authFetchJson(
    `/wishlists/${id}/items/${itemId}`,
    { method: "DELETE" },
  );
  return NextResponse.json(data, { status });
}
