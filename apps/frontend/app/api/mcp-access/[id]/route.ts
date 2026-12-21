import { NextRequest, NextResponse } from "next/server";
import { authFetchJson } from "@/lib/server-auth-fetch";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { status, data } = await authFetchJson(`/mcp-access/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return NextResponse.json(data, { status });
}
