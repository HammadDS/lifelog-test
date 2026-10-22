"use client";

import { Bell, Lightbulb } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import MoodIcon from "@/components/mood-icon";
import type { Message } from "@/lib/backend";
import { mood } from "@/lib/moods";
import { saveSettings, send } from "../../actions";
import { Composer, type ComposerHandle, Messages, useStickToBottom } from "./parts";

const STARTERS = ["Today was long", "Something good happened", "I tried something new", "Can I vent for a minute?"];

type Props = {
  greeting: string;
  name: string | null;
  timezone: string;
  now: string;
  today: string;
  todayMood: number | null;
  todayPrompt: string;
  unread: number;
  draft: string;
};

/** A blank chat. The first message creates it, then the page moves to that chat. */
export default function NewChat(props: Props) {
  const { greeting, name, timezone, now, today, todayMood, todayPrompt, unread } = props;
  const router = useRouter();
  const [draft, setDraft] = useState(props.draft);
  const [pending, setPending] = useState<Message[]>([]);
  const [error, setError] = useState<string | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const list = useStickToBottom([pending.length]);

  // Pick up the device's time zone once, so "today" and Saturday mean the user's today and Saturday.
  useEffect(() => {
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezone === "UTC" && device && device !== "UTC") void saveSettings({ timezone: device });
  }, [timezone]);

  async function submit() {
    const text = draft.trim();
    if (!text || pending.length) return;
    setPending([{ role: "user", text, at: new Date().toISOString() }]);
    setDraft("");
    setError(null);
    const result = await send(null, text).catch(() => ({ ok: false as const, error: "Didn't send. Try again." }));
    if (result.ok) {
      router.replace(`/chat/${result.chat.id}`);
    } else {
      setPending([]);
      setDraft((d) => d || text);
      setError(result.error);
      composer.current?.focus();
    }
  }

  const feeling = mood(todayMood);

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
      <header className="flex items-start justify-between gap-4 px-5 pb-2 pt-6 md:px-8 lg:pt-8">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight md:text-3xl">
            {greeting}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="text-sm text-ink-faint">A new chat. Lifelog is listening.</p>
        </div>
        <Link
          href={`/journal/${today}`}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition active:scale-[0.98] ${
            feeling?.soft ?? "bg-sunken text-ink-soft hover:text-ink"
          }`}
        >
          {feeling && <MoodIcon value={feeling.value} size={18} weight="fill" aria-hidden />}
          {feeling ? `Feeling ${feeling.label.toLowerCase()}` : "Log today's mood"}
        </Link>
      </header>

      <div ref={list} className="flex flex-1 flex-col overflow-y-auto px-5 py-4 md:px-8" aria-live="polite">
        {pending.length ? (
          <Messages messages={pending} timezone={timezone} now={now} animateFrom={0} typing />
        ) : (
          <div className="m-auto max-w-md py-8 text-center">
            <p className="font-display text-3xl font-semibold tracking-tight">What&apos;s been going on?</p>
            <p className="mt-3 leading-relaxed text-ink-soft">
              Tell Lifelog about your day. It listens, asks one good question, and remembers what matters to you.
            </p>
            {unread > 0 && (
              <Link
                href="/notifications"
                className="mx-auto mt-6 flex max-w-sm items-center gap-3 rounded-[24px] bg-raised p-4 text-left ring-1 ring-line transition hover:ring-accent/60"
              >
                <Bell size={20} weight="fill" className="shrink-0 text-accent" aria-hidden />
                <span className="text-sm">
                  <span className="font-semibold">Lifelog asked you {unread === 1 ? "something" : `${unread} things`}.</span>{" "}
                  <span className="text-ink-soft">Answer when you like.</span>
                </span>
              </Link>
            )}
            <button
              onClick={() => { setDraft(todayPrompt); composer.current?.focus(); }}
              className="mx-auto mt-4 flex max-w-sm items-start gap-3 rounded-[24px] bg-accent-soft p-4 text-left text-accent-soft-ink transition active:scale-[0.99]"
            >
              <Lightbulb size={20} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
              <span>
                <span className="block text-xs font-medium">Today&apos;s prompt</span>
                <span className="font-display text-lg font-medium leading-snug">{todayPrompt}</span>
              </span>
            </button>
            <ul className="mt-4 flex flex-wrap justify-center gap-2">
              {STARTERS.map((text) => (
                <li key={text}>
                  <button
                    onClick={() => { setDraft(text); composer.current?.focus(); }}
                    className="rounded-full bg-raised px-4 py-2 text-sm font-medium text-ink ring-1 ring-line transition hover:ring-accent/60 active:scale-[0.98]"
                  >
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="px-5 pb-4 md:px-8 md:pb-6">
        {error && (
          <p role="alert" className="mb-2 px-2 text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <Composer ref={composer} draft={draft} onDraft={setDraft} onSend={() => void submit()} disabled={pending.length > 0} />
      </div>
    </div>
  );
}
