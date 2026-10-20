"use client";

import { Microphone, PaperPlaneRight, Stop } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import Bubble from "@/components/bubble";
import type { Message } from "@/lib/backend";
import { dayKey, dayLabel, timeLabel } from "@/lib/format";
import { transcribe } from "../../actions";

// Pieces shared by the new-chat screen and an open chat.

export const MAX_MESSAGE = 4000;
const MAX_RECORDING = 60; // seconds; the backend refuses much longer voice notes
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const spring = { type: "spring", stiffness: 380, damping: 30 } as const;

/** Messages grouped under day labels; messages after `animateFrom` slide in. */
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
    const out: { key: string; label: string; items: { message: Message; index: number }[] }[] = [];
    messages.forEach((message, index) => {
      const key = dayKey(message.at, timezone);
      if (out.at(-1)?.key !== key) {
        out.push({ key, label: `${dayLabel(message.at, timezone, new Date(now))}, ${timeLabel(message.at, timezone)}`, items: [] });
      }
      out.at(-1)!.items.push({ message, index });
    });
    return out;
  }, [messages, timezone, now]);

  return (
    <div className="mt-auto flex flex-col gap-6">
      {groups.map((group) => (
        <section key={group.key} className="flex flex-col gap-2" aria-label={group.label}>
          <p className="mx-auto mb-1 rounded-full bg-sunken px-3 py-1 text-xs font-medium text-ink-faint">{group.label}</p>
          {group.items.map(({ message, index }) => (
            <motion.div
              key={index}
              className="flex flex-col"
              initial={index >= animateFrom ? { opacity: 0, y: 10, scale: 0.98 } : false}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={spring}
            >
              <Bubble role={message.role} title={timeLabel(message.at, timezone)}>
                {message.text}
              </Bubble>
            </motion.div>
          ))}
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
      className="flex w-fit items-center gap-1 self-start rounded-[24px] rounded-bl-md bg-raised px-4 py-3.5 ring-1 ring-line"
      aria-label="Lifelog is typing"
    >
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-ink-faint"
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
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
  }
>(function Composer({ draft, onDraft, onSend, disabled, placeholder = "How was your day?" }, ref) {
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

  return (
    <div>
      <form
        onSubmit={(e) => { e.preventDefault(); onSend(); }}
        className="flex items-end gap-2 rounded-[28px] bg-raised p-2 shadow-[0_8px_30px_rgb(28_25_23/0.06)] ring-1 ring-line focus-within:ring-accent/60"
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
          className="max-h-42 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus-visible:outline-none"
        />
        <button
          type="button"
          onClick={voice === "recording" ? () => recorder.current?.stop() : () => void record()}
          disabled={voice === "writing"}
          aria-label={voice === "recording" ? "Stop recording" : "Record a voice note"}
          className={`grid size-11 shrink-0 place-items-center rounded-full transition active:scale-95 disabled:opacity-40 ${
            voice === "recording" ? "bg-accent-soft text-accent-soft-ink" : "text-ink-soft hover:bg-sunken hover:text-ink"
          }`}
        >
          {voice === "recording" ? <Stop size={20} weight="fill" /> : <Microphone size={20} />}
        </button>
        <button
          type="submit"
          aria-label="Send"
          disabled={!draft.trim() || disabled}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition active:scale-95 disabled:opacity-40"
        >
          <PaperPlaneRight size={20} weight="fill" />
        </button>
      </form>
      <p className="mt-2 px-3 text-xs text-ink-faint" aria-live="polite">
        {voice === "recording" ? (
          `Recording ${clock(seconds)} of ${clock(MAX_RECORDING)}. Tap stop when you're done.`
        ) : voice === "writing" ? (
          "Writing out your voice note..."
        ) : voiceError ? (
          <span className="text-red-700 dark:text-red-400">{voiceError}</span>
        ) : draft.length > MAX_MESSAGE - 500 ? (
          `${draft.length.toLocaleString("en")} of ${MAX_MESSAGE.toLocaleString("en")} characters`
        ) : (
          "Enter to send, Shift + Enter for a new line"
        )}
      </p>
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
