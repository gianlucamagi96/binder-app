import { NextRequest, NextResponse } from "next/server";
import { authFetchJson } from "@/lib/server-auth-fetch";

type Context = { params: Promise<{ path: string[] }> };

// Inoltra al backend le sole rotte /graded/... (dashboard, carte, certificati, carte seguite).
async function forward(request: NextRequest, { params }: Context, method: string) {
  const { path } = await params;
  const target = `/graded/${path.map(encodeURIComponent).join("/")}`;
  const body = method === "PUT" || method === "POST" ? await request.text() : undefined;
  const { status, data } = await authFetchJson(target, {
    method,
    ...(body ? { headers: { "Content-Type": "application/json" }, body } : {}),
  });
  return NextResponse.json(data, { status });
}

export const GET = (request: NextRequest, context: Context) => forward(request, context, "GET");
export const POST = (request: NextRequest, context: Context) => forward(request, context, "POST");
export const PUT = (request: NextRequest, context: Context) => forward(request, context, "PUT");
export const DELETE = (request: NextRequest, context: Context) => forward(request, context, "DELETE");
