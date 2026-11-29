import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { PaletteId } from "./palettes";
import { ACCESS, BACKEND, REFRESH, UNLOCK, clearSession, forwardHeaders, storeTokens, type Tokens } from "./session";

// Server-side only: the browser never sees a token or the backend URL.

export type Message = { role: "user" | "assistant"; text: string; at: string };
// See docs/memory-standard.md: what is kept, and how strength is counted.
export type Fact = {
  id: number;
  key: string;
  value: string;
  category: "fact" | "goal" | "belief" | "preference";
  quote: string | null; // the user's own words it came from; null once they edited it, or from before quotes
  learned_at: string;
};
export type Interest = {
  id: number;
  name: string;
  kind: "interest" | "person";
  status: "active" | "fading" | "dropped";
  source: string;
  first_seen: string;
  last_mentioned: string;
  days: string[]; // days it came up in a chat, oldest first
  strength: "mentioned" | "recurring" | "established";
  facts: Fact[];
  history: (Fact & { valid_to: string })[]; // values that newer ones replaced
};
export type Me = {
  email: string;
  email_verified: boolean;
  name: string | null;
  timezone: string;
  checkins_enabled: boolean;
  gender: "woman" | "man" | null; // only orders the palettes in Settings
  palette: PaletteId;
  pin_enabled: boolean;
  created_at: string;
  stats: { conversations: number; messages: number; interests: number };
};
export type ChatSummary = {
  id: number;
  title: string | null;
  started_by: "user" | "bot";
  trigger_reason: string | null;
  at: string;
  last_at: string;
  messages: number;
  preview: string;
};
export type Chat = ChatSummary & { transcript: Message[] };
export type Notice = {
  id: number;
  kind: "follow_up" | "decay_check" | "quiet" | "check_in" | "weekly";
  question: string;
  reason: string;
  interest: string | null;
  status: "pending" | "answered" | "dismissed";
  deliver_at: string;
  read: boolean;
  conversation_id: number | null;
};
export type Device = { id: string; user_agent: string; ip: string; created_at: string; last_used_at: string; current: boolean };
// What a reset link would take over: unclaimed is a never-confirmed account holding data, so someone else may have made it.
export type Claim = { unclaimed: boolean; days: number; chats: number; memories: number; photos: number };
export type Prompts = { grateful?: string[]; great?: string; kind?: string; good?: string[]; better?: string };
export type DaySummary = { day: string; mood: number | null; activities: string[]; has_entry: boolean; messages: number; photos: number };
export type Photo = { id: number; width: number; height: number };
export type Memory = { label: string; day: string; mood: number | null; text: string; photo: number | null };
export type SearchResult = {
  day: string;
  mood: number | null;
  activities: string[];
  snippets: { source: "entry" | "prompt" | "chat"; text: string }[];
  photos: number;
};
export type Tag = { tag: string; days: number };
export type Day = {
  day: string;
  mood: number | null;
  activities: string[];
  text: string | null;
  text_by: "ai" | "user" | null;
  written_from: number;
  prompts: Prompts;
  messages: Message[];
  stale: boolean;
  suggestions: string[];
  photos: Photo[];
};
export type Insights = {
  today: string;
  streak: { current: number; longest: number };
  days_journaled: number;
  mood_week: { this_week: number | null; last_week: number | null };
  patterns: { activity: string; with: number; without: number; days: number; delta: number }[];
  year: { day: string; mood: number }[];
};
export type Reflection = {
  first_day: string;
  last_day: string; // a Monday-to-Sunday week unless they picked other days, at most 31
  content: { summary: string; themes: string[]; mood: string; wins: string[]; carry_forward: string[] };
  created_at: string;
};

/** A token the backend refused although it looked fresh: refresh once via /session, then return here. */
export async function refused(): Promise<never> {
  const here = (await headers()).get("x-lifelog-url") ?? "/home";
  redirect(`/session?next=${encodeURIComponent(here)}`);
}

async function authHeaders(): Promise<Record<string, string> | null> {
  const jar = await cookies();
  const access = jar.get(ACCESS)?.value;
  if (!access) return null;
  return { authorization: `Bearer ${access}`, "x-unlock": jar.get(UNLOCK)?.value ?? "", ...forwardHeaders(await headers()) };
}

/**
 * GET as the signed-in visitor. null when the backend can't answer. Safe in Server Components.
 * No session sends them to /signin; a locked journal to the passcode screen.
 */
export async function read<T>(path: string): Promise<T | null> {
  const auth = await authHeaders();
  if (!auth) redirect("/signin");
  let res: Response;
  try {
    res = await fetch(`${BACKEND}${path}`, { headers: auth });
  } catch {
    return null; // backend down: pages show their empty state, actions report the error
  }
  if (res.status === 401) await refused();
  if (res.status === 423) redirect("/lock");
  return res.ok ? ((await res.json()) as T) : null;
}

/** GET without parsing, for streaming files (photos). null when signed out. */
export async function raw(path: string): Promise<Response | null> {
  const auth = await authHeaders();
  return auth ? fetch(`${BACKEND}${path}`, { headers: auth }) : null;
}

/** A change as the signed-in visitor. Server Functions only. A locked journal redirects to the passcode screen. */
export async function write(
  path: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body?: unknown,
  { contentType = "" } = {},
): Promise<Response> {
  const auth = await authHeaders();
  if (!auth) return new Response(null, { status: 401 });
  const binary = body instanceof ArrayBuffer;
  const res = await fetch(`${BACKEND}${path}`, {
    method,
    headers: { ...auth, ...(body === undefined ? {} : { "content-type": binary ? contentType : "application/json" }) },
    body: body === undefined ? undefined : binary ? body : JSON.stringify(body),
  });
  if (res.status === 401) await refused();
  if (res.status === 423) redirect("/lock");
  return res;
}

/** Calls an /auth endpoint that needs no session (sign in, sign up, reset...). Server Functions only. */
export async function publicPost(path: string, body: unknown): Promise<Response> {
  return fetch(`${BACKEND}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...forwardHeaders(await headers()) },
    body: JSON.stringify(body),
  });
}

export async function startSession(tokens: Tokens) {
  storeTokens(await cookies(), tokens);
}

export async function endSession() {
  const jar = await cookies();
  const refresh = jar.get(REFRESH)?.value;
  if (refresh) {
    await publicPost("/auth/logout", { refresh_token: refresh }).catch(() => null); // the cookies go either way
  }
  clearSession(jar);
}

export async function setUnlock(token: string | null) {
  const jar = await cookies();
  if (token) {
    jar.set(UNLOCK, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  } else jar.delete(UNLOCK);
}
