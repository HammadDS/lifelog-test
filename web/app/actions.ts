"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { endSession, setUnlock, write, type ChatSummary, type Day, type Photo, type Prompts, type Reflection } from "@/lib/backend";
import { isPalette } from "@/lib/palettes";

// Anyone can POST to a Server Action, so every input is checked here as well as in the backend.

const MAX_MESSAGE = 4000;
const OFFLINE = "Lifelog can't be reached right now. Try again in a moment.";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

async function attempt<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e); // let Next.js redirects (e.g. to the passcode screen) through
    return { ok: false, error: OFFLINE };
  }
}

// --- chats ---

const sendFailed = (status: number) =>
  status === 429 ? "That's a lot of messages. Take a breather and try again soon." : "Didn't send. Try again.";

/** Sends a message: into chat `id`, or into a new chat when `id` is null. */
export async function send(id: unknown, text: unknown): Promise<Result<{ reply: string; chat: ChatSummary }>> {
  if (typeof text !== "string" || !text.trim() || text.length > MAX_MESSAGE) {
    return { ok: false, error: `Messages are 1 to ${MAX_MESSAGE} characters.` };
  }
  if (id !== null && !isId(id)) return { ok: false, error: "Couldn't find that chat." };
  return attempt<{ reply: string; chat: ChatSummary }>(async () => {
    const res = await write(id === null ? "/conversations" : `/conversations/${id}/messages`, "POST", { text: text.trim() });
    if (!res.ok) return { ok: false, error: res.status === 404 ? "That chat was deleted." : sendFailed(res.status) };
    const data = (await res.json()) as { reply: string; conversation: ChatSummary };
    refresh(); // the chat list re-sorts with this chat on top
    return { ok: true, reply: data.reply, chat: data.conversation };
  });
}

export async function renameChat(id: unknown, title: unknown): Promise<Result> {
  if (!isId(id) || typeof title !== "string" || !title.trim() || title.length > 80) {
    return { ok: false, error: "Titles are 1 to 80 characters." };
  }
  return change(`/conversations/${id}`, "PATCH", { title: title.trim() });
}

export async function deleteChat(id: unknown): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Couldn't find that chat." };
  const result = await change(`/conversations/${id}`, "DELETE");
  if (result.ok) redirect("/chat");
  return result;
}

// --- notifications ---

/** Opens (or reopens) the chat Lifelog starts with the question, and goes there. */
const WEEK = "/home#reflection-heading";

export async function answerNotice(id: unknown): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Couldn't find that question." };
  const result = await attempt<{ chat: number | null }>(async () => {
    const res = await write(`/notifications/${id}/answer`, "POST");
    if (!res.ok) return { ok: false, error: "That question is no longer open." };
    return { ok: true, chat: ((await res.json()) as { conversation_id: number | null }).conversation_id };
  });
  // Saturday's look back has no chat: it is the weekly section on Home.
  if (result.ok) redirect(result.chat ? `/chat/${result.chat}` : WEEK);
  return result;
}

export async function resolveNotice(id: unknown, how: unknown): Promise<Result> {
  if (!isId(id) || (how !== "dismiss" && how !== "still" && how !== "stopped")) {
    return { ok: false, error: "Couldn't update that question." };
  }
  return change(`/notifications/${id}/${how}`, "POST");
}

export async function markNoticesRead(): Promise<Result> {
  return change("/notifications/read", "POST");
}

// --- push notifications (lib/push.ts) ---

const PUSH_OFF = "Couldn't change notifications. Try again.";
const isEndpoint = (v: unknown): v is string => isText(v, 2000) && v.startsWith("https://");

/** Notifications on for this device: `sub` is PushSubscription.toJSON(). */
export async function savePush(sub: unknown): Promise<Result> {
  const { endpoint, keys } = (sub ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (!isEndpoint(endpoint) || !isText(p256dh, 200) || !isText(auth, 100)) return { ok: false, error: PUSH_OFF };
  return attempt(async () => {
    const res = await write("/push/subscriptions", "POST", { endpoint, keys: { p256dh, auth } });
    return res.ok ? { ok: true } : { ok: false, error: PUSH_OFF };
  });
}

export async function removePush(endpoint: unknown): Promise<Result> {
  if (!isEndpoint(endpoint)) return { ok: false, error: PUSH_OFF };
  return attempt(async () => {
    const res = await write("/push/subscriptions", "DELETE", { endpoint });
    return res.ok ? { ok: true } : { ok: false, error: PUSH_OFF };
  });
}

export async function saveSettings(input: {
  name?: unknown;
  timezone?: unknown;
  checkins_enabled?: unknown;
  gender?: unknown;
  palette?: unknown;
}): Promise<Result> {
  const body: Record<string, string | boolean> = {};
  if (input.gender !== undefined) {
    if (input.gender !== "" && input.gender !== "woman" && input.gender !== "man") return { ok: false, error: "Pick one of the options." };
    body.gender = input.gender;
  }
  if (input.palette !== undefined) {
    if (!isPalette(input.palette)) return { ok: false, error: "Pick one of the palettes." };
    body.palette = input.palette;
  }
  if (input.name !== undefined) {
    if (typeof input.name !== "string" || input.name.length > 60) return { ok: false, error: "Names are up to 60 characters." };
    body.name = input.name;
  }
  if (input.timezone !== undefined) {
    if (typeof input.timezone !== "string" || input.timezone.length > 64) return { ok: false, error: "Pick a time zone from the list." };
    body.timezone = input.timezone;
  }
  if (input.checkins_enabled !== undefined) {
    if (typeof input.checkins_enabled !== "boolean") return { ok: false, error: "Something went wrong. Try again." };
    body.checkins_enabled = input.checkins_enabled;
  }
  return attempt(async () => {
    const res = await write("/me", "PATCH", body);
    if (!res.ok) return { ok: false, error: res.status === 422 ? "Pick a time zone from the list." : "Couldn't save. Try again." };
    refresh();
    return { ok: true };
  });
}

async function change(path: string, method: "PATCH" | "DELETE" | "POST", body?: unknown): Promise<Result> {
  return attempt(async () => {
    const res = await write(path, method, body);
    if (!res.ok) return { ok: false, error: "Couldn't save that. Refresh and try again." };
    refresh();
    return { ok: true };
  });
}

export async function editFact(id: unknown, value: unknown): Promise<Result> {
  if (!isId(id) || typeof value !== "string" || !value.trim() || value.length > 500) {
    return { ok: false, error: "Details are 1 to 500 characters." };
  }
  return change(`/facts/${id}`, "PATCH", { value: value.trim() });
}

export async function forgetFact(id: unknown): Promise<Result> {
  return isId(id) ? change(`/facts/${id}`, "DELETE") : { ok: false, error: "Couldn't find that detail." };
}

export async function setInterestStatus(id: unknown, status: unknown): Promise<Result> {
  if (!isId(id) || (status !== "active" && status !== "dropped")) return { ok: false, error: "Couldn't update that." };
  return change(`/interests/${id}`, "PATCH", { status });
}

export async function forgetInterest(id: unknown): Promise<Result> {
  return isId(id) ? change(`/interests/${id}`, "DELETE") : { ok: false, error: "Couldn't find that." };
}

export async function deleteAccount(password: unknown): Promise<Result> {
  if (typeof password !== "string" || !password || password.length > 128) return { ok: false, error: "Enter your password." };
  let res: Response;
  try {
    res = await write("/users/me", "DELETE", { password });
  } catch {
    return { ok: false, error: OFFLINE };
  }
  if (res.status === 403) return { ok: false, error: "That password is wrong." };
  if (res.status === 429) return { ok: false, error: "Too many tries. Wait a few minutes." };
  if (!res.ok) return { ok: false, error: "Couldn't delete your account. Try again." };
  await endSession();
  redirect("/");
}

// --- journal ---

export async function saveDay(
  day: unknown,
  changes: { mood?: unknown; activities?: unknown; text?: unknown; prompts?: unknown },
): Promise<Result> {
  if (!isDay(day)) return { ok: false, error: "That isn't a day." };
  const body: Record<string, unknown> = {};
  if (changes.mood !== undefined) {
    if (changes.mood !== null && !(Number.isInteger(changes.mood) && (changes.mood as number) >= 1 && (changes.mood as number) <= 5)) {
      return { ok: false, error: "Pick a mood from the five." };
    }
    body.mood = changes.mood;
  }
  if (changes.activities !== undefined) {
    const a = changes.activities;
    if (!Array.isArray(a) || a.length > 12 || !a.every((x) => isText(x, 30))) return { ok: false, error: "Up to 12 activities, 30 characters each." };
    body.activities = a;
  }
  if (changes.text !== undefined) {
    if (!isText(changes.text, 20000)) return { ok: false, error: "Entries are up to 20,000 characters." };
    body.text = changes.text;
  }
  if (changes.prompts !== undefined) {
    const p = changes.prompts as Prompts;
    const list = (v: unknown) => v === undefined || (Array.isArray(v) && v.length <= 3 && v.every((x) => isText(x, 300)));
    const line = (v: unknown) => v === undefined || isText(v, 300);
    if (typeof p !== "object" || p === null || !list(p.grateful) || !list(p.good) || !line(p.great) || !line(p.kind) || !line(p.better)) {
      return { ok: false, error: "Answers are up to 300 characters." };
    }
    body.prompts = { grateful: p.grateful, great: p.great, kind: p.kind, good: p.good, better: p.better };
  }
  return attempt(async () => {
    const res = await write(`/days/${day}`, "PATCH", body);
    if (!res.ok) return { ok: false, error: "Couldn't save. Try again." };
    refresh();
    return { ok: true };
  });
}

export async function writeEntry(day: unknown, force = false): Promise<Result<{ day: Day }>> {
  if (!isDay(day)) return { ok: false, error: "That isn't a day." };
  return attempt(async () => {
    const res = await write(`/days/${day}/write${force ? "?force=true" : ""}`, "POST");
    if (res.ok) return { ok: true, day: (await res.json()) as Day };
    if (res.status === 409) return { ok: false, error: "You wrote this one yourself, so Lifelog left it alone." };
    if (res.status === 422) return { ok: false, error: "Nothing to write from yet. Talk to Lifelog or fill in a prompt first." };
    return { ok: false, error: "Lifelog couldn't write it right now. Try again in a moment." };
  });
}

export async function writeReflection(first: unknown, last: unknown): Promise<Result<{ reflection: Reflection }>> {
  if (!isDay(first) || !isDay(last) || last < first) return { ok: false, error: "Pick a first and a last day." };
  return attempt(async () => {
    const res = await write("/reflections", "POST", { first_day: first, last_day: last });
    if (res.ok) {
      refresh();
      return { ok: true, reflection: (await res.json()) as Reflection };
    }
    if (res.status === 422) return { ok: false, error: "Nothing in your journal on those days yet, or the range is over 31 days." };
    return { ok: false, error: "Lifelog couldn't write it right now. Try again in a moment." };
  });
}

// --- passcode lock ---

const isPin = (v: unknown): v is string => typeof v === "string" && /^\d{4,8}$/.test(v);
// Only same-site paths, so the lock screen can't be used to bounce people elsewhere.
const safeNext = (v: unknown) => (typeof v === "string" && /^\/(?!\/)[\w\-/]*$/.test(v) ? v : "/home");

/** Too many wrong passcodes: the backend says whether to wait or to use the account password now. */
async function tooManyTries(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  return typeof body?.detail === "string" ? body.detail : "Too many tries. Wait a few minutes, then try again.";
}

export async function unlock(pin: unknown, next: unknown): Promise<Result> {
  if (!isPin(pin)) return { ok: false, error: "Passcodes are 4 to 8 digits." };
  const result = await attempt<object>(async () => {
    const res = await write("/unlock", "POST", { pin });
    if (res.ok) {
      await setUnlock(((await res.json()) as { unlock: string | null }).unlock);
      return { ok: true };
    }
    if (res.status === 429) return { ok: false, error: await tooManyTries(res) };
    if (res.status === 401) return { ok: false, error: "This device isn't signed in to a journal." };
    return { ok: false, error: "That passcode is wrong." };
  });
  if (result.ok) redirect(safeNext(next));
  return result;
}

export async function setPin(pin: unknown, current?: unknown): Promise<Result> {
  if (!isPin(pin)) return { ok: false, error: "Passcodes are 4 to 8 digits." };
  if (current !== undefined && !isPin(current)) return { ok: false, error: "The current passcode is wrong." };
  return attempt(async () => {
    const res = await write("/me/pin", "PUT", current === undefined ? { pin } : { pin, current });
    if (res.status === 429) return { ok: false, error: await tooManyTries(res) };
    if (!res.ok) return { ok: false, error: res.status === 403 ? "The current passcode is wrong." : "Couldn't save. Try again." };
    await setUnlock(((await res.json()) as { unlock: string }).unlock);
    refresh();
    return { ok: true };
  });
}

export async function disablePin(pin: unknown): Promise<Result> {
  if (!isPin(pin)) return { ok: false, error: "That passcode is wrong." };
  return attempt(async () => {
    const res = await write("/me/pin/disable", "POST", { pin });
    if (res.status === 429) return { ok: false, error: await tooManyTries(res) };
    if (!res.ok) return { ok: false, error: res.status === 403 ? "That passcode is wrong." : "Couldn't save. Try again." };
    await setUnlock(null);
    refresh();
    return { ok: true };
  });
}

export async function lockNow() {
  try {
    await write("/lock", "POST");
  } catch {
    // Even if the backend can't be reached, dropping the cookie locks this browser.
  }
  await setUnlock(null);
  redirect("/lock");
}

/** "Forgot your passcode": the account password removes it. */
export async function resetPasscode(password: unknown, next: unknown): Promise<Result> {
  if (typeof password !== "string" || !password || password.length > 128) return { ok: false, error: "Enter your password." };
  const result = await attempt<object>(async () => {
    const res = await write("/me/pin/reset", "POST", { password });
    if (res.ok) return { ok: true };
    return { ok: false, error: res.status === 429 ? "Too many tries. Wait a few minutes." : "That password is wrong." };
  });
  if (result.ok) {
    await setUnlock(null);
    redirect(safeNext(next));
  }
  return result;
}

// --- photos ---

export async function addPhoto(day: unknown, form: FormData): Promise<Result<{ photo: Photo }>> {
  const file = form.get("photo");
  if (!isDay(day) || !(file instanceof Blob) || !file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
    return { ok: false, error: "Photos are images up to 8 MB." };
  }
  return attempt(async () => {
    const res = await write(`/days/${day}/photos`, "POST", await file.arrayBuffer(), { contentType: file.type });
    if (res.ok) {
      refresh();
      return { ok: true, photo: (await res.json()) as Photo };
    }
    if (res.status === 409) return { ok: false, error: "That's six photos already, the most for one day." };
    if (res.status === 422) return { ok: false, error: "That file isn't a photo Lifelog can read." };
    if (res.status === 429) return { ok: false, error: "That's a lot of photos at once. Try again in a while." };
    if (res.status === 507) return { ok: false, error: "Your photo space is full. Delete some photos to add new ones." };
    return { ok: false, error: "Couldn't add the photo. Try again." };
  });
}

/** A recorded voice note to text, via the backend's self-hosted Whisper. The audio isn't kept. */
export async function transcribe(form: FormData): Promise<Result<{ text: string }>> {
  // No type check: some browsers label recordings with an empty type. The backend decodes it or refuses it.
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return { ok: false, error: "The recording came through empty. Try again." };
  if (audio.size > 5 * 1024 * 1024) return { ok: false, error: "Voice notes are up to one minute." };
  return attempt(async () => {
    const res = await write("/transcribe", "POST", await audio.arrayBuffer(), {
      contentType: audio.type || "application/octet-stream",
    });
    if (res.ok) return { ok: true, text: ((await res.json()) as { text: string }).text };
    if (res.status === 429) return { ok: false, error: "That's a lot of voice notes. Wait a minute and try again." };
    if (res.status === 503) return { ok: false, error: "Lifelog is busy with other voice notes. Try again in a moment." };
    return { ok: false, error: "Couldn't make out that voice note. Try again." };
  });
}

export async function deletePhoto(id: unknown): Promise<Result> {
  return isId(id) ? change(`/photos/${id}`, "DELETE") : { ok: false, error: "Couldn't find that photo." };
}
