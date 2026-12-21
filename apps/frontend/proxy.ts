import { NextRequest, NextResponse } from "next/server";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, RETURN_TO_COOKIE, RETURN_TO_MAX_AGE } from "@/lib/auth";

const PROTECTED_PATHS = ["/dashboard", "/tcg-picker", "/binders", "/scan", "/collezione", "/profilo", "/connetti"];

export function proxy(request: NextRequest) {
  const isProtected = PROTECTED_PATHS.some((path) =>
    request.nextUrl.pathname.startsWith(path),
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  // Controllo solo di presenza: gira su Edge Runtime e non verifica la
  // firma del JWT. La validazione reale avviene lato server quando la
  // pagina chiama /api/auth/me (che tenta anche un refresh silenzioso).
  const hasSession =
    request.cookies.has(ACCESS_TOKEN_COOKIE) || request.cookies.has(REFRESH_TOKEN_COOKIE);

  if (!hasSession) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("from", request.nextUrl.pathname);
    const response = NextResponse.redirect(loginUrl);
    // Il consenso di un connettore MCP riprende dopo il login (anche con Google).
    if (request.nextUrl.pathname === "/connetti") {
      response.cookies.set(RETURN_TO_COOKIE, `${request.nextUrl.pathname}${request.nextUrl.search}`, {
        maxAge: RETURN_TO_MAX_AGE,
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });
    }
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/tcg-picker/:path*",
    "/binders/:path*",
    "/scan",
    "/scan/:path*",
    "/collezione",
    "/profilo/:path*",
    "/connetti",
  ],
};
