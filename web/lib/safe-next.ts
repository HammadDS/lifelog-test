/**
 * Where to go after signing in or unlocking: only same-site paths, so a crafted ?next= can't bounce people elsewhere.
 * Checks the URL as the router will read it, not the raw string: "/.//evil.example" normalizes to "//evil.example".
 */
export function safeNext(v: unknown): string {
  const url = typeof v === "string" && v.startsWith("/") ? URL.parse(v, "http://x") : null;
  return url?.origin === "http://x" && !url.pathname.startsWith("//") ? url.pathname + url.search : "/home";
}
