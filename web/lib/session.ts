// Session cookies, shared by proxy.ts (which keeps the access token fresh) and server code.
// All are httpOnly: page scripts can never read a token, so an XSS bug can't steal a session.

export const BACKEND = process.env.BACKEND_URL ?? "http://127.0.0.1:8008";
export const ACCESS = "ll_access"; // JWT, 15 minutes
export const REFRESH = "ll_refresh"; // opaque, rotated on every use, 30 days
export const UNLOCK = "ll_unlock"; // passcode session; browser-session cookie, so closing the browser locks again

const secure = process.env.NODE_ENV === "production";

export type Tokens = { access_token: string; refresh_token: string | null; expires_in: number };

/** Works with both `cookies()` in Server Functions and `response.cookies` in proxy.ts. */
type CookieJar = {
  set(name: string, value: string, options: Record<string, unknown>): unknown;
  delete(name: string): unknown;
};

export function storeTokens(jar: CookieJar, tokens: Tokens) {
  jar.set(ACCESS, tokens.access_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: tokens.expires_in });
  // A null refresh token means another request already rotated it; keep the cookie that request set.
  if (tokens.refresh_token) {
    jar.set(REFRESH, tokens.refresh_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 30 * 24 * 3600 });
  }
}

export function clearSession(jar: CookieJar) {
  jar.delete(ACCESS);
  jar.delete(REFRESH);
  jar.delete(UNLOCK);
}

/** Seconds until the JWT expires, read without verifying (the backend verifies; this only decides when to refresh). */
export function secondsLeft(jwt: string | undefined): number {
  if (!jwt) return 0;
  try {
    const payload = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? payload.exp - Date.now() / 1000 : 0;
  } catch {
    return 0;
  }
}

/**
 * The visitor's IP and browser, so backend rate limits and the sessions list see them, not this server.
 * Only the last X-Forwarded-For entry: the edge proxy appended it; anything before it the client could have written.
 */
export function forwardHeaders(source: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  const ip = source.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  if (ip) out["x-forwarded-for"] = ip;
  const ua = source.get("user-agent");
  if (ua) out["user-agent"] = ua.slice(0, 200);
  return out;
}
