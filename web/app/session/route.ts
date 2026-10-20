import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BACKEND, REFRESH, clearSession, forwardHeaders, storeTokens, type Tokens } from "@/lib/session";

// Where pages go when the backend refuses an access token that still looks fresh (a revoked session, a rotated
// signing key). One refresh attempt, then back to the page; if that fails, a clean sign-out. Never a loop.
const safeNext = (v: string | null) => (v && /^\/(?!\/)[\w\-/?=&.%]*$/.test(v) ? v : "/journal");

export async function GET(request: Request) {
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const jar = await cookies();
  const token = jar.get(REFRESH)?.value;
  if (token) {
    const res = await fetch(`${BACKEND}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json", ...forwardHeaders(request.headers) },
      body: JSON.stringify({ refresh_token: token }),
    }).catch(() => null);
    if (res?.ok) {
      storeTokens(jar, (await res.json()) as Tokens);
      redirect(next);
    }
  }
  clearSession(jar);
  redirect(`/signin?next=${encodeURIComponent(next)}`);
}
