import { NextResponse, type NextRequest } from "next/server";
import { ACCESS, BACKEND, REFRESH, clearSession, forwardHeaders, secondsLeft, storeTokens, type Tokens } from "@/lib/session";

// Runs before every page, Server Function and route handler (see matcher). It:
// 1. refreshes an access token that has expired or is about to, so pages always render signed in;
// 2. sends signed-out visitors from app pages to /signin, and signed-in ones away from the auth pages.
// Every backend call still checks the session itself; this is the convenience layer, not the security boundary.

const PUBLIC = ["/", "/signin", "/signup", "/forgot", "/reset", "/verify", "/session"];
const AUTH_PAGES = ["/signin", "/signup", "/forgot"];

async function refresh(request: NextRequest): Promise<Tokens | null> {
  const token = request.cookies.get(REFRESH)?.value;
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json", ...forwardHeaders(request.headers) },
      body: JSON.stringify({ refresh_token: token }),
    });
    return res.ok ? ((await res.json()) as Tokens) : null;
  } catch {
    return null; // backend unreachable: let the page render its offline state rather than signing out
  }
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC.includes(path);
  let signedIn = secondsLeft(request.cookies.get(ACCESS)?.value) > 60;
  let tokens: Tokens | null = null;

  if (!signedIn && request.cookies.has(REFRESH)) {
    tokens = await refresh(request);
    signedIn = tokens !== null;
    if (tokens) request.cookies.set(ACCESS, tokens.access_token); // the page rendering now sees the new token
  }

  let response: NextResponse;
  if (!signedIn && !isPublic) {
    const to = new URL("/signin", request.url);
    if (path !== "/lock") to.searchParams.set("next", path + request.nextUrl.search);
    response = NextResponse.redirect(to);
  } else if (signedIn && (AUTH_PAGES.includes(path) || path === "/")) {
    response = NextResponse.redirect(new URL("/home", request.url));
  } else {
    request.headers.set("x-lifelog-url", path + request.nextUrl.search); // so a refused token can come back here
    response = NextResponse.next({ request: { headers: request.headers } });
  }

  if (tokens) storeTokens(response.cookies, tokens);
  else if (!signedIn && request.cookies.has(REFRESH)) clearSession(response.cookies); // refresh token is dead
  return response;
}

export const config = {
  // The service worker and the manifest load signed out too (a Home Screen install, a worker update check).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
