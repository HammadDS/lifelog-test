"use client";

import { Bell, CaretRight, Lightbulb } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import MoodIcon from "@/components/mood-icon";
import type { Message } from "@/lib/backend";
import { mood } from "@/lib/moods";
import { saveSettings, send } from "../../actions";
import { Composer, type ComposerHandle, Messages, NavBar, UNDER_BAR, useStickToBottom } from "./parts";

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

  // Same chrome as an open chat. The greeting sits at the top of the thread, like the contact card in Messages.
  return (
    <div className="relative h-full">
      <div ref={list} className={`flex h-full flex-col overflow-y-auto overscroll-contain ${UNDER_BAR}`}>
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-3">
          <header className="flex flex-col items-center pt-6 text-center">
            <h1 className="text-headline">
              {greeting}
              {name ? `, ${name}` : ""}
            </h1>
            <p className="text-subhead text-ink-faint">A new chat. Lifelog is listening.</p>
            <Link
              href={`/journal/${today}`}
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-subhead transition active:scale-[0.97] ${
                feeling?.soft ?? "bg-sunken text-ink-soft"
              }`}
            >
              {feeling && <MoodIcon value={feeling.value} size={18} weight="fill" aria-hidden />}
              {feeling ? `Feeling ${feeling.label.toLowerCase()}` : "Log today's mood"}
            </Link>
          </header>

          <div className="flex flex-1 flex-col" aria-live="polite">
            {pending.length ? (
              <Messages messages={pending} timezone={timezone} now={now} animateFrom={0} typing />
            ) : (
              <div className="m-auto w-full max-w-md py-8 text-center">
                <p className="text-title-1">What&apos;s been going on?</p>
                <p className="mt-2 text-subhead leading-relaxed text-ink-soft">
                  Tell Lifelog about your day. It listens, asks one good question, and remembers what matters to you.
                </p>
                {unread > 0 && (
                  <Link
                    href="/notifications"
                    className="mt-6 flex items-center gap-3 rounded-[20px] bg-sunken px-4 py-3 text-left transition-colors active:bg-fill-strong"
                  >
                    <span className="icon-tile bg-sys-red">
                      <Bell size={18} weight="fill" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 text-subhead">
                      <span className="font-semibold">Lifelog asked you {unread === 1 ? "something" : `${unread} things`}.</span>{" "}
                      <span className="text-ink-soft">Answer when you like.</span>
                    </span>
                    <CaretRight size={14} weight="bold" className="shrink-0 text-ink-faint" aria-hidden />
                  </Link>
                )}
                <button
                  onClick={() => { setDraft(todayPrompt); composer.current?.focus(); }}
                  className="mt-3 flex w-full items-start gap-3 rounded-[20px] bg-accent-soft p-4 text-left text-accent-soft-ink transition active:scale-[0.99]"
                >
                  <Lightbulb size={20} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
                  <span>
                    <span className="block text-footnote">Today&apos;s prompt</span>
                    <span className="mt-0.5 block text-headline">{todayPrompt}</span>
                  </span>
                </button>
                <ul className="mt-4 flex flex-wrap justify-center gap-2">
                  {STARTERS.map((text) => (
                    <li key={text}>
                      <button
                        onClick={() => { setDraft(text); composer.current?.focus(); }}
                        className="rounded-full bg-sunken px-3 py-1.5 text-subhead text-ink transition-colors active:bg-fill-strong"
                      >
                        {text}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
        <Composer ref={composer} draft={draft} onDraft={setDraft} onSend={() => void submit()} disabled={pending.length > 0} error={error} />
      </div>
      <NavBar title="New chat" />
    </div>
  );
}
