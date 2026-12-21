import { NextResponse } from "next/server";
import { authFetchJson } from "@/lib/server-auth-fetch";

export async function GET() {
  const { status, data } = await authFetchJson("/mcp-access");
  return NextResponse.json(data, { status });
}
