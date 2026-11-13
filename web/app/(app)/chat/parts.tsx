"use client";

import { ArrowUp, CaretLeft, Microphone, Stop } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import Bubble from "@/components/bubble";
import type { Message } from "@/lib/backend";
import { dayKey, dayLabel, timeLabel } from "@/lib/format";
import { EASE_IN_OUT, SPRING } from "@/lib/motion";
import { transcribe } from "../../actions";

// Pieces shared by the new-chat screen and an open chat.

export const MAX_MESSAGE = 4000;
const MAX_RECORDING = 60; // seconds; the backend refuses much longer voice notes
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** The thread's top padding: room under the nav bar, which floats over the scroller. */
export const UNDER_BAR = "pt-[calc(env(safe-area-inset-top,0px)+3.25rem)]";

/**
 * The thread's nav bar (Messages): "Chats" back on phones, the title centred, actions at the right. It floats over
 * the thread so messages scroll under its blur. The blur is its own layer, not this element, so a popover inside the
 * bar can blur the thread under it too.
 */
export function NavBar({ title, h1, children }: { title?: string; h1?: boolean; children?: React.ReactNode }) {
  const Title = h1 ? "h1" : "p";
  return (
    <div className="absolute inset-x-0 top-0 z-10 pt-[env(safe-area-inset-top,0px)]">
      <div aria-hidden className="material absolute inset-0 -z-10" />
      <div className="relative mx-auto flex h-[3.25rem] max-w-3xl items-center gap-2 px-4">
        <Link
          href="/chat"
          aria-label="All chats"
          className="-ml-2 inline-flex min-h-11 shrink-0 items-center gap-0.5 pr-2 text-body text-accent transition-opacity active:opacity-55 lg:hidden"
        >
          <CaretLeft size={22} weight="bold" aria-hidden />
          Chats
        </Link>
        {title && <Title className="pointer-events-none absolute inset-x-28 truncate text-center text-headline">{title}</Title>}
        {children}
      </div>
    </div>
  );
}

/** Messages under day labels, iMessage style; messages after `animateFrom` slide in. */
export function Messages({
  messages,
  timezone,
  now,
  animateFrom,
  typing,
}: {
  messages: Message[];
  timezone: string;
  now: string;
  animateFrom: number;
  typing: boolean;
}) {
  const groups = useMemo(() => {
    const out: { key: string; day: string; time: string; items: { message: Message; index: number }[] }[] = [];
    messages.forEach((message, index) => {
      const key = dayKey(message.at, timezone);
      if (out.at(-1)?.key !== key) {
        out.push({ key, day: dayLabel(message.at, timezone, new Date(now)), time: timeLabel(message.at, timezone), items: [] });
      }
      out.at(-1)!.items.push({ message, index });
    });
    return out;
  }, [messages, timezone, now]);

  return (
    <div className="mt-auto flex flex-col">
      {groups.map((group, g) => (
        <section key={group.key} className={`flex flex-col ${g ? "mt-6" : ""}`} aria-label={`${group.day}, ${group.time}`}>
          <p className="mb-2 text-center text-footnote text-ink-faint">
            <span className="font-semibold">{group.day}</span> {group.time}
          </p>
          {group.items.map(({ message, index }, i) => {
            const same = (j: number) => group.items[j]?.message.role === message.role;
            return (
              <motion.div
                key={index}
                // A run from one speaker sits close together, and only its last bubble keeps the tail.
                className={`flex flex-col ${i === 0 ? "" : same(i - 1) ? "mt-0.5" : "mt-2"} ${same(i + 1) ? "[&>div]:rounded-[20px]" : ""}`}
                initial={index >= animateFrom ? { opacity: 0, y: 10, scale: 0.98 } : false}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={SPRING}
              >
                <Bubble role={message.role} title={timeLabel(message.at, timezone)}>
                  {message.text}
                </Bubble>
              </motion.div>
            );
          })}
        </section>
      ))}
      {typing && <Typing />}
    </div>
  );
}

export function Typing() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-2 flex h-[2.375rem] w-fit items-center gap-1 self-start rounded-[20px] rounded-bl-md bg-sunken px-3.5"
      aria-label="Lifelog is typing"
    >
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-2 rounded-full bg-ink-faint"
          animate={{ opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2, ease: EASE_IN_OUT }}
        />
      ))}
    </motion.div>
  );
}

export type ComposerHandle = { focus: () => void };

/** Auto-growing message box. Enter sends, Shift+Enter adds a line. A voice note's words land in the box to check. */
export const Composer = forwardRef<
  ComposerHandle,
  {
    draft: string;
    onDraft: React.Dispatch<React.SetStateAction<string>>;
    onSend: () => void;
    disabled: boolean;
    placeholder?: string;
    error?: string | null;
  }
>(function Composer({ draft, onDraft, onSend, disabled, placeholder = "How was your day?", error }, ref) {
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId(); // unique even when Next keeps an earlier chat mounted (hidden) for back navigation
  const recorder = useRef<MediaRecorder | null>(null);
  const [voice, setVoice] = useState<"idle" | "recording" | "writing">("idle");
  const [seconds, setSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }));

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [draft]);

  useEffect(() => {
    if (voice !== "recording") return;
    const started = Date.now();
    const tick = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= MAX_RECORDING) recorder.current?.stop();
    }, 250);
    return () => clearInterval(tick);
  }, [voice]);

  // Leaving the chat mid-recording drops the recording and turns the microphone off.
  useEffect(
    () => () => {
      const rec = recorder.current;
      if (rec?.state !== "recording") return;
      rec.onstop = null;
      rec.stop();
      rec.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  async function record() {
    setVoiceError(null);
    if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") {
      setVoiceError("This browser can't record voice notes.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setVoiceError(
        e instanceof DOMException && e.name === "NotFoundError"
          ? "No microphone found."
          : "Allow the microphone in your browser to record a voice note.",
      );
      return;
    }
    const rec = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setVoice("writing");
      const form = new FormData();
      form.append("audio", new Blob(chunks, { type: rec.mimeType || chunks[0]?.type }));
      const result = await transcribe(form).catch(() => ({ ok: false as const, error: "Couldn't reach Lifelog. Try again." }));
      setVoice("idle");
      if (!result.ok) setVoiceError(result.error);
      else if (!result.text) setVoiceError("Didn't catch any words. Try again a little closer to the microphone.");
      else {
        onDraft((d) => (d.trim() ? `${d.trimEnd()} ${result.text}` : result.text));
        input.current?.focus();
      }
    };
    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setVoice("recording");
  }

  const hint =
    voice === "recording"
      ? `Recording ${clock(seconds)} of ${clock(MAX_RECORDING)}. Tap stop when you're done.`
      : voice === "writing"
        ? "Writing out your voice note..."
        : voiceError
          ? <span className="text-danger">{voiceError}</span>
          : draft.length > MAX_MESSAGE - 500
            ? `${draft.length.toLocaleString("en")} of ${MAX_MESSAGE.toLocaleString("en")} characters`
            : null;

  // The bar pins to the bottom of the thread's scroller, so the last messages scroll under its blur.
  return (
    <div className="material sticky bottom-0 z-10 mt-auto pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] pt-2">
      <div className="mx-auto max-w-3xl px-3">
        {error && (
          <p role="alert" className="mb-1.5 px-4 text-footnote text-danger">
            {error}
          </p>
        )}
        <form
          onSubmit={(e) => { e.preventDefault(); onSend(); }}
          className="flex items-end rounded-[20px] border border-line bg-raised transition-colors focus-within:border-accent/60"
        >
          <label htmlFor={id} className="sr-only">
            Message Lifelog
          </label>
          <textarea
            id={id}
            ref={input}
            rows={1}
            value={draft}
            maxLength={MAX_MESSAGE}
            onChange={(e) => {
              onDraft(e.target.value);
              setVoiceError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={placeholder}
            enterKeyHint="send"
            className="max-h-42 min-w-0 flex-1 resize-none bg-transparent py-2 pl-3.5 pr-2 text-body text-ink outline-none! placeholder:text-ink-faint"
          />
          <button
            type="button"
            onClick={voice === "recording" ? () => recorder.current?.stop() : () => void record()}
            disabled={voice === "writing"}
            aria-label={voice === "recording" ? "Stop recording" : "Record a voice note"}
            className={`hit relative my-[3px] grid size-8 shrink-0 place-items-center rounded-full transition-opacity active:opacity-55 disabled:opacity-40 ${
              voice === "recording" ? "bg-sys-red text-white" : "text-accent"
            }`}
          >
            {voice === "recording" ? <Stop size={14} weight="fill" /> : <Microphone size={22} />}
          </button>
          <button
            type="submit"
            aria-label="Send"
            disabled={!draft.trim() || disabled}
            className="hit relative my-[3px] ml-3 mr-[3px] grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition-transform active:scale-90 disabled:bg-fill-strong disabled:text-ink-faint disabled:active:scale-100"
          >
            <ArrowUp size={18} weight="bold" />
          </button>
        </form>
        <p className="px-4 text-caption text-ink-faint" aria-live="polite">
          {hint ? (
            <span className="mt-1.5 block">{hint}</span>
          ) : (
            // A keyboard tip, so it only shows where there is usually a keyboard.
            <span className="mt-1.5 hidden lg:block">Enter to send, Shift + Enter for a new line</span>
          )}
        </p>
      </div>
    </div>
  );
});

/** Keeps a scroll container pinned to its newest message. */
export function useStickToBottom(deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}
