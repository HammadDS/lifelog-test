"use client";

import { ArrowsClockwise, Check, MoonStars, NotePencil, Plus, Sparkle, Sun } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { saveDay, writeEntry } from "@/app/actions";
import Bubble from "@/components/bubble";
import MoodPicker from "@/components/mood-picker";
import type { Day, Prompts } from "@/lib/backend";
import { timeLabel } from "@/lib/format";
import { hue } from "@/lib/hues";
import Photos from "./photos";

export default function DayView({ entry, timezone, isToday }: { entry: Day; timezone: string; isToday: boolean }) {
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby={`mood-${entry.day}`}>
        <h2 id={`mood-${entry.day}`} className="mb-4 font-display text-xl font-semibold">
          {isToday ? "How are you feeling?" : "How you felt"}
        </h2>
        <div className="max-w-md">
          <MoodPicker day={entry.day} value={entry.mood} />
        </div>
      </section>

      <Activities day={entry.day} initial={entry.activities} suggestions={entry.suggestions} />
      <EntryCard entry={entry} />
      <Photos day={entry.day} initial={entry.photos} />

      <section aria-label="Prompts" className="grid gap-4 md:grid-cols-2">
        <PromptCard
          day={entry.day}
          initial={entry.prompts}
          icon={<Sun size={20} weight="fill" aria-hidden />}
          title="Morning"
          tint="bg-amber-50 ring-amber-200/80 dark:bg-amber-400/[0.07] dark:ring-amber-400/20"
          fields={[
            { key: "grateful", label: "Three things I'm grateful for", list: true },
            { key: "great", label: "What would make today great?" },
            { key: "kind", label: "Something kind to tell myself" },
          ]}
        />
        <PromptCard
          day={entry.day}
          initial={entry.prompts}
          icon={<MoonStars size={20} weight="fill" aria-hidden />}
          title="Evening"
          tint="bg-sky-50 ring-sky-200/80 dark:bg-sky-400/[0.07] dark:ring-sky-400/20"
          fields={[
            { key: "good", label: "Three good things that happened", list: true },
            { key: "better", label: "What would have made today better?" },
          ]}
        />
      </section>

      {entry.messages.length > 0 && (
        <details className="group rounded-[24px] bg-sunken p-5">
          <summary className="cursor-pointer list-none font-medium marker:hidden">
            Your chat with Lifelog that day
            <span className="ml-2 text-ink-faint">{entry.messages.length} messages</span>
          </summary>
          <div className="mt-4 flex flex-col gap-2">
            {entry.messages.map((m, i) => (
              <Bubble key={i} role={m.role} title={timeLabel(m.at, timezone)}>
                {m.text}
              </Bubble>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function Activities({ day, initial, suggestions }: { day: string; initial: string[]; suggestions: string[] }) {
  const [selected, setSelected] = useState(initial);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const options = [...new Set([...selected, ...suggestions])];

  const save = (next: string[]) => {
    const before = selected;
    setSelected(next);
    start(async () => {
      const result = await saveDay(day, { activities: next });
      if (!result.ok) {
        setSelected(before);
        setError(result.error);
      } else setError(null);
    });
  };
  const toggle = (a: string) => save(selected.includes(a) ? selected.filter((x) => x !== a) : [...selected, a].slice(0, 12));
  const add = () => {
    const a = custom.trim().toLowerCase().slice(0, 30);
    if (a && !selected.includes(a)) save([...selected, a].slice(0, 12));
    setCustom("");
  };

  return (
    <section aria-labelledby={`activities-${day}`}>
      <h2 id={`activities-${day}`} className="font-display text-xl font-semibold">
        What filled the day
      </h2>
      <p className="mt-1 text-sm text-ink-faint">Lifelog uses these to spot what lifts your mood.</p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {options.map((a) => {
          const on = selected.includes(a);
          return (
            <li key={a}>
              <button
                aria-pressed={on}
                onClick={() => toggle(a)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition active:scale-[0.98] ${
                  on ? `${hue(a).chip} ring-1 ring-current/20` : "bg-sunken text-ink-soft hover:text-ink"
                }`}
              >
                {a}
              </button>
            </li>
          );
        })}
        <li>
          <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex items-center rounded-full ring-1 ring-line focus-within:ring-accent">
            <label htmlFor={`new-activity-${day}`} className="sr-only">
              Add an activity
            </label>
            <input
              id={`new-activity-${day}`}
              value={custom}
              maxLength={30}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="Add your own"
              className="w-32 bg-transparent py-2 pl-4 text-sm outline-none placeholder:text-ink-faint focus-visible:outline-none"
            />
            <button type="submit" aria-label="Add" className="grid size-9 place-items-center rounded-full text-ink-soft hover:text-ink">
              <Plus size={16} weight="bold" />
            </button>
          </form>
        </li>
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}

function EntryCard({ entry }: { entry: Day }) {
  const [text, setText] = useState(entry.text);
  const [by, setBy] = useState(entry.text_by);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.text ?? "");
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const started = useRef(false);

  const write = async (force = false) => {
    setWriting(true);
    setError(null);
    const result = await writeEntry(entry.day, force);
    if (result.ok) {
      setText(result.day.text);
      setBy(result.day.text_by);
      setDraft(result.day.text ?? "");
    } else setError(result.error);
    setWriting(false);
  };

  // Lifelog keeps its own draft up to date: new chat since the last draft means a fresh write-up.
  useEffect(() => {
    if (entry.stale && !started.current) {
      started.current = true;
      void write();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = () =>
    start(async () => {
      const result = await saveDay(entry.day, { text: draft });
      if (result.ok) {
        setText(draft.trim() || null);
        setBy(draft.trim() ? "user" : null);
        setEditing(false);
        setError(null);
      } else setError(result.error);
    });

  return (
    <section aria-labelledby={`entry-${entry.day}`} className="rounded-[24px] bg-raised p-6 ring-1 ring-line md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`entry-${entry.day}`} className="font-display text-xl font-semibold">
          The entry
        </h2>
        {text && !editing && (
          <p className="inline-flex items-center gap-1.5 text-sm text-ink-faint">
            {by === "ai" ? <Sparkle size={16} weight="fill" className="text-accent" aria-hidden /> : <NotePencil size={16} aria-hidden />}
            {by === "ai" ? "Written by Lifelog from your chat" : "Written by you"}
          </p>
        )}
      </div>

      {writing ? (
        <div className="mt-5 space-y-2.5" aria-live="polite">
          <p className="text-sm text-ink-faint">Lifelog is writing this up...</p>
          {[100, 92, 96, 60].map((w) => (
            <div key={w} className="h-4 rounded-full bg-sunken motion-safe:animate-pulse" style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : editing ? (
        <div className="mt-4">
          <label htmlFor={`entry-text-${entry.day}`} className="sr-only">
            Entry
          </label>
          <textarea
            id={`entry-text-${entry.day}`}
            autoFocus
            value={draft}
            maxLength={20000}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
            className="w-full resize-y rounded-[20px] bg-surface p-4 text-[16px] leading-relaxed ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
          />
          <div className="mt-3 flex gap-2">
            <button
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98] disabled:opacity-60"
            >
              <Check size={16} weight="bold" aria-hidden /> Save entry
            </button>
            <button
              onClick={() => { setDraft(text ?? ""); setEditing(false); }}
              className="rounded-full px-5 py-2.5 text-sm font-medium transition hover:bg-sunken"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : text ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <p className="mt-4 max-w-[65ch] whitespace-pre-wrap text-[17px] leading-relaxed">{text}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line transition hover:bg-sunken"
            >
              <NotePencil size={16} aria-hidden /> Edit
            </button>
            {entry.messages.length > 0 && (
              <button
                onClick={() => void write(true)}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-ink-soft transition hover:bg-sunken hover:text-ink"
              >
                <ArrowsClockwise size={16} aria-hidden /> {by === "user" ? "Let Lifelog rewrite it" : "Rewrite"}
              </button>
            )}
          </div>
        </motion.div>
      ) : (
        <div className="mt-4">
          <p className="max-w-[55ch] text-ink-soft">
            Nothing written yet. Talk to Lifelog and it will write this page for you, or write it yourself.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/chat/new"
              className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
            >
              Talk to Lifelog
            </Link>
            <button
              onClick={() => setEditing(true)}
              className="rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-line transition hover:bg-sunken"
            >
              Write it myself
            </button>
            {(entry.mood || entry.activities.length > 0 || Object.keys(entry.prompts).length > 0) && (
              <button
                onClick={() => void write()}
                className="inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-line transition hover:bg-sunken"
              >
                <Sparkle size={16} aria-hidden /> Write it from my notes
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}

type Field = { key: keyof Prompts; label: string; list?: boolean };

function PromptCard({
  day,
  initial,
  icon,
  title,
  tint,
  fields,
}: {
  day: string;
  initial: Prompts;
  icon: React.ReactNode;
  title: string;
  tint: string;
  fields: Field[];
}) {
  const [values, setValues] = useState<Prompts>(initial);
  const saved = useRef(JSON.stringify(initial));
  const [status, setStatus] = useState<string | null>(null);
  const [, start] = useTransition();

  // Saves when you leave a field, only if something changed.
  const save = () => {
    const now = JSON.stringify(values);
    if (now === saved.current) return;
    start(async () => {
      const result = await saveDay(day, { prompts: values });
      if (result.ok) {
        saved.current = now;
        setStatus("Saved");
      } else setStatus(result.error);
    });
  };

  const setList = (key: keyof Prompts, i: number, v: string) =>
    setValues((p) => {
      const list = [...((p[key] as string[] | undefined) ?? ["", "", ""])];
      while (list.length < 3) list.push("");
      list[i] = v;
      return { ...p, [key]: list };
    });

  return (
    <article className={`rounded-[24px] p-6 ring-1 ${tint}`}>
      <header className="mb-4 flex items-center justify-between">
        <h2 className="inline-flex items-center gap-2 font-display text-xl font-semibold">
          {icon} {title}
        </h2>
        {status && (
          <span role="status" className="text-xs font-medium text-ink-faint">
            {status}
          </span>
        )}
      </header>
      <div className="flex flex-col gap-5">
        {fields.map((f) =>
          f.list ? (
            <fieldset key={f.key} className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{f.label}</legend>
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-4 text-sm font-medium text-ink-faint" aria-hidden>
                    {i + 1}
                  </span>
                  <label htmlFor={`${day}-${f.key}-${i}`} className="sr-only">
                    {f.label}, {i + 1}
                  </label>
                  <input
                    id={`${day}-${f.key}-${i}`}
                    value={((values[f.key] as string[] | undefined) ?? [])[i] ?? ""}
                    maxLength={300}
                    onChange={(e) => setList(f.key, i, e.target.value)}
                    onBlur={save}
                    className="min-w-0 flex-1 rounded-full bg-raised px-4 py-2 text-[15px] ring-1 ring-line outline-none transition focus:ring-2 focus:ring-accent"
                  />
                </div>
              ))}
            </fieldset>
          ) : (
            <div key={f.key} className="flex flex-col gap-2">
              <label htmlFor={`${day}-${f.key}`} className="text-sm font-medium">
                {f.label}
              </label>
              <input
                id={`${day}-${f.key}`}
                value={(values[f.key] as string | undefined) ?? ""}
                maxLength={300}
                onChange={(e) => setValues((p) => ({ ...p, [f.key]: e.target.value }))}
                onBlur={save}
                className="rounded-full bg-raised px-4 py-2 text-[15px] ring-1 ring-line outline-none transition focus:ring-2 focus:ring-accent"
              />
            </div>
          ),
        )}
      </div>
    </article>
  );
}
