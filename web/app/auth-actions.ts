"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { endSession, publicPost, startSession, write } from "@/lib/backend";
import type { Tokens } from "@/lib/session";

// Form actions for the auth pages (used with useActionState). Inputs are checked here and again in the backend.

// `values` refills what was typed after a failed submit (React resets the form); passwords are never echoed.
export type FormState = { error?: string; done?: string; values?: Record<string, string> } | null;

const OFFLINE = "Lifelog can't be reached right now. Try again in a moment.";
const str = (form: FormData, key: string) => String(form.get(key) ?? "");
// Only same-site paths, so a crafted ?next= can't bounce people to another site after signing in.
const safeNext = (v: unknown) => (typeof v === "string" && /^\/(?!\/)[\w\-/?=&.%]*$/.test(v) ? v : "/journal");

async function detail(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    return typeof body.detail === "string" ? body.detail : fallback; // validation errors arrive as a list
  } catch {
    return fallback;
  }
}

async function post(path: string, body: unknown): Promise<Response | null> {
  try {
    return await publicPost(path, body);
  } catch {
    return null;
  }
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim();
  const password = str(form, "password");
  if (!email || !password) return { values: { email }, error: "Enter your email and password." };
  if (email.length > 254 || password.length > 128) return { values: { email }, error: "Email or password is wrong." };
  const res = await post("/auth/login", { email, password });
  if (!res) return { values: { email }, error: OFFLINE };
  if (res.status === 429) return { values: { email }, error: await detail(res, "Too many attempts. Try again in a few minutes.") };
  if (!res.ok) return { values: { email }, error: "Email or password is wrong." };
  await startSession((await res.json()) as Tokens);
  redirect(safeNext(form.get("next")));
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const name = str(form, "name").trim();
  const email = str(form, "email").trim();
  const password = str(form, "password");
  if (!email || !password) return { values: { name, email }, error: "Enter your email and a password." };
  if (name.length > 60) return { values: { name, email }, error: "Names are up to 60 characters." };
  if (password.length < 10) return { values: { name, email }, error: "Use at least 10 characters for your password." };
  const res = await post("/auth/signup", { name: name || null, email, password, timezone: str(form, "timezone") || null });
  if (!res) return { values: { name, email }, error: OFFLINE };
  if (!res.ok) return { values: { name, email }, error: await detail(res, res.status === 422 ? "Check your email address." : "Couldn't create your account.") };
  await startSession((await res.json()) as Tokens);
  redirect("/chat");
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim();
  if (!email || email.length > 254) return { values: { email }, error: "Enter the email you signed up with." };
  const res = await post("/auth/forgot", { email });
  if (!res) return { values: { email }, error: OFFLINE };
  if (res.status === 429) return { values: { email }, error: "Too many requests. Try again later." };
  return { done: "If that email has an account, a reset link is on its way. It works for 30 minutes." };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const token = str(form, "token");
  const password = str(form, "password");
  if (!token) return { error: "This link is missing its code. Ask for a new one." };
  if (password.length < 10) return { error: "Use at least 10 characters." };
  if (password !== str(form, "confirm")) return { error: "The two passwords don't match." };
  const res = await post("/auth/reset", { token, password });
  if (!res) return { error: OFFLINE };
  if (!res.ok) return { error: await detail(res, "That didn't work. Ask for a new link.") };
  await startSession((await res.json()) as Tokens);
  redirect("/journal");
}

export async function verifyEmail(_: FormState, form: FormData): Promise<FormState> {
  const res = await post("/auth/verify", { token: str(form, "token") });
  if (!res) return { error: OFFLINE };
  if (!res.ok) return { error: "This link has expired or was already used." };
  return { done: "Your email is confirmed." };
}

export async function resendVerification(): Promise<FormState> {
  try {
    const res = await write("/auth/verify/resend", "POST");
    if (res.status === 429) return { error: "Sent a few already. Check your inbox, or try again in an hour." };
    return res.ok ? { done: "Sent. Check your inbox." } : { error: "Couldn't send it. Try again." };
  } catch {
    return { error: OFFLINE };
  }
}

export async function signOut() {
  await endSession();
  redirect("/signin");
}

export async function signOutEverywhere() {
  try {
    await write("/auth/logout-all", "POST");
  } catch {
    // this browser signs out regardless
  }
  await endSession();
  redirect("/signin");
}

export async function endDevice(id: unknown): Promise<FormState> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return { error: "Couldn't find that device." };
  try {
    const res = await write(`/auth/sessions/${id}`, "DELETE");
    if (!res.ok) return { error: "Couldn't sign that device out." };
  } catch {
    return { error: OFFLINE };
  }
  refresh();
  return { done: "Signed out." };
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const current = str(form, "current");
  const next = str(form, "new");
  if (!current) return { error: "Enter your current password." };
  if (next.length < 10) return { error: "Use at least 10 characters for the new password." };
  if (next !== str(form, "confirm")) return { error: "The two new passwords don't match." };
  try {
    const res = await write("/auth/password", "POST", { current, new: next });
    if (!res.ok) return { error: await detail(res, "Couldn't change it. Try again.") };
  } catch {
    return { error: OFFLINE };
  }
  refresh();
  return { done: "Password changed. Other devices were signed out." };
}
