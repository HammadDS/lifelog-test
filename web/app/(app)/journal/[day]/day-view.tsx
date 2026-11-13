"use client";

import { ArrowsClockwise, CaretRight, Check, MoonStars, NotePencil, Plus, Sparkle, Sun } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { saveDay, writeEntry } from "@/app/actions";
import Bubble from "@/components/bubble";
import MoodPicker from "@/components/mood-picker";
import type { Day, Prompts } from "@/lib/backend";
import { timeLabel } from "@/lib/format";
import Photos from "./photos";

export default function DayView({ entry, timezone, isToday }: { entry: Day; timezone: string; isToday: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <EntryCard entry={entry} />
      <Photos day={entry.day} initial={entry.photos} />

      <section aria-labelledby={`mood-${entry.day}`}>
        <h2 id={`mood-${entry.day}`} className="mb-3 text-title-3">
          {isToday ? "How are you feeling?" : "How you felt"}
        </h2>
        <div className="card p-4">
          <MoodPicker day={entry.day} value={entry.mood} />
        </div>
      </section>

      <Activities day={entry.day} initial={entry.activities} suggestions={entry.suggestions} />

      <section aria-label="Prompts" className="grid gap-8 md:grid-cols-2">
        <PromptCard
          day={entry.day}
          initial={entry.prompts}
          icon={<Sun size={22} weight="fill" className="text-sys-orange" aria-hidden />}
          title="Morning"
          fields={[
            { key: "grateful", label: "Three things I'm grateful for", list: true },
            { key: "great", label: "What would make today great?" },
            { key: "kind", label: "Something kind to tell myself" },
          ]}
        />
        <PromptCard
          day={entry.day}
          initial={entry.prompts}
          icon={<MoonStars size={22} weight="fill" className="text-sys-indigo" aria-hidden />}
          title="Evening"
          fields={[
            { key: "good", label: "Three good things that happened", list: true },
            { key: "better", label: "What would have made today better?" },
          ]}
        />
      </section>

      {entry.messages.length > 0 && (
        <details className="group">
          <summary className="card row pressable cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="flex-1">Your chat with Lifelog that day</span>
            <span className="text-body text-ink-faint tabular-nums">{entry.messages.length} messages</span>
            <CaretRight size={14} weight="bold" className="text-ink-faint transition-transform group-open:rotate-90" aria-hidden />
          </summary>
          <div className="card mt-3 flex flex-col gap-2 p-3">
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
      <h2 id={`activities-${day}`} className="mb-3 text-title-3">
        What filled the day
      </h2>
      <ul className="card flex flex-wrap gap-2 p-4">
        {options.map((a) => {
          const on = selected.includes(a);
          return (
            <li key={a}>
              <button
                aria-pressed={on}
                onClick={() => toggle(a)}
                className={`rounded-full px-3 py-1.5 text-subhead transition-[background-color,color,scale] active:scale-[0.96] ${
                  on ? "bg-accent font-semibold text-accent-ink" : "bg-sunken text-ink"
                }`}
              >
                {a}
              </button>
            </li>
          );
        })}
        <li>
          <form
            onSubmit={(e) => { e.preventDefault(); add(); }}
            className="flex items-center rounded-full bg-sunken focus-within:ring-2 focus-within:ring-accent"
          >
            <label htmlFor={`new-activity-${day}`} className="sr-only">
              Add an activity
            </label>
            <input
              id={`new-activity-${day}`}
              value={custom}
              maxLength={30}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="Add your own"
              enterKeyHint="done"
              className="w-32 bg-transparent py-1.5 pl-3 text-callout outline-none placeholder:text-ink-faint focus-visible:outline-none"
            />
            <button type="submit" aria-label="Add" className="hit relative grid size-8 place-items-center rounded-full text-accent transition-opacity active:opacity-55">
              <Plus size={16} weight="bold" />
            </button>
          </form>
        </li>
      </ul>
      <p className="section-note">Lifelog uses these to spot what lifts your mood.</p>
      {error && (
        <p role="alert" className="section-note text-danger">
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
    <section aria-labelledby={`entry-${entry.day}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={`entry-${entry.day}`} className="text-title-3">
          The entry
        </h2>
        {text && !editing && (
          <p className="inline-flex items-center gap-1 text-footnote text-ink-faint">
            {by === "ai" ? <Sparkle size={14} weight="fill" className="text-accent" aria-hidden /> : <NotePencil size={14} aria-hidden />}
            {by === "ai" ? "Written by Lifelog from your chat" : "Written by you"}
          </p>
        )}
      </div>

      <div className="card p-5">
        {writing ? (
          <div className="space-y-2.5" aria-live="polite">
            <p className="text-subhead text-ink-faint">Lifelog is writing this up...</p>
            {[100, 92, 96, 60].map((w) => (
              <div key={w} className="h-4 rounded-full bg-sunken motion-safe:animate-pulse" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : editing ? (
          <div>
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
              className="field resize-y leading-relaxed focus:ring-2 focus:ring-accent"
            />
            <div className="mt-3 flex gap-2">
              <button onClick={save} disabled={saving} className="btn btn-filled btn-sm">
                <Check size={16} weight="bold" aria-hidden /> Save entry
              </button>
              <button onClick={() => { setDraft(text ?? ""); setEditing(false); }} className="btn btn-plain btn-sm">
                Cancel
              </button>
            </div>
          </div>
        ) : text ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <p className="max-w-[65ch] whitespace-pre-wrap text-body leading-relaxed">{text}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button onClick={() => setEditing(true)} className="btn btn-tinted btn-sm">
                <NotePencil size={16} aria-hidden /> Edit
              </button>
              {entry.messages.length > 0 && (
                <button onClick={() => void write(true)} className="btn btn-plain btn-sm">
                  <ArrowsClockwise size={16} aria-hidden /> {by === "user" ? "Let Lifelog rewrite it" : "Rewrite"}
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          <div>
            <p className="max-w-[55ch] text-body text-ink-soft">
              Nothing written yet. Talk to Lifelog and it will write this page for you, or write it yourself.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/chat/new" className="btn btn-filled btn-sm">
                Talk to Lifelog
              </Link>
              <button onClick={() => setEditing(true)} className="btn btn-tinted btn-sm">
                Write it myself
              </button>
              {(entry.mood || entry.activities.length > 0 || Object.keys(entry.prompts).length > 0) && (
                <button onClick={() => void write()} className="btn btn-gray btn-sm">
                  <Sparkle size={16} aria-hidden /> Write it from my notes
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-footnote text-danger">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

type Field = { key: keyof Prompts; label: string; list?: boolean };

function PromptCard({
  day,
  initial,
  icon,
  title,
  fields,
}: {
  day: string;
  initial: Prompts;
  icon: React.ReactNode;
  title: string;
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
    <div>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 text-title-3">
          {icon} {title}
        </h2>
        {status && (
          <span role="status" className="text-footnote text-ink-faint">
            {status}
          </span>
        )}
      </header>
      {/* Each question is an inset grouped list, its answers the rows (iOS Settings). */}
      <div className="flex flex-col gap-5">
        {fields.map((f) =>
          f.list ? (
            <fieldset key={f.key} className="min-w-0">
              <legend className="section-label normal-case tracking-normal">{f.label}</legend>
              <div className="grouped">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="row">
                    <span className="w-3 text-body text-ink-faint tabular-nums" aria-hidden>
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
                      className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none"
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          ) : (
            <div key={f.key}>
              <label htmlFor={`${day}-${f.key}`} className="section-label block normal-case tracking-normal">
                {f.label}
              </label>
              <div className="grouped">
                <input
                  id={`${day}-${f.key}`}
                  value={(values[f.key] as string | undefined) ?? ""}
                  maxLength={300}
                  onChange={(e) => setValues((p) => ({ ...p, [f.key]: e.target.value }))}
                  onBlur={save}
                  className="field"
                />
              </div>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
