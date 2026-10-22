"use client";

import { ArrowsClockwise, Quotes, Sparkle } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState, useTransition } from "react";
import { writeReflection } from "@/app/actions";
import type { Reflection } from "@/lib/backend";
import { addDays, mondayOf, shortDay } from "@/lib/format";

const MAX_DAYS = 31;
const RANGES = [
  { id: "week", label: "This week", about: "your week" },
  { id: "3", label: "Last 3 days", about: "the last 3 days" },
  { id: "14", label: "Last 14 days", about: "the last 14 days" },
  { id: "30", label: "Last 30 days", about: "the last 30 days" },
  { id: "pick", label: "Pick dates", about: "those days" },
] as const;
type Range = (typeof RANGES)[number]["id"];

/** A look back over this week, or days they pick (write or rewrite it), with earlier ones folded away below. */
export default function Reflections({ reflections, today, hasJournal }: { reflections: Reflection[]; today: string; hasJournal: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [range, setRange] = useState<Range>("week");
  const [picked, setPicked] = useState({ first: addDays(today, -6), last: today });
  const week = mondayOf(today);
  const [first, last] =
    range === "week" ? [week, addDays(week, 6)] : range === "pick" ? [picked.first, picked.last] : [addDays(today, 1 - Number(range)), today];
  const span = Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1;
  const valid = span >= 1 && span <= MAX_DAYS && first <= today;
  const current = reflections.find((r) => r.first_day === first && r.last_day === last);
  const past = reflections.filter((r) => r !== current);
  const about = RANGES.find((r) => r.id === range)!.about;

  const write = () =>
    start(async () => {
      const result = await writeReflection(first, last);
      setError(result.ok ? null : result.error);
    });

  return (
    <section aria-labelledby="reflection-heading">
      <h2 id="reflection-heading" className="font-display text-2xl font-semibold tracking-tight">
        Looking back
      </h2>
      <p className="mt-1 text-ink-soft">
        {shortDay(first)} to {shortDay(last)}
      </p>

      <div role="group" aria-label="Which days" className="mt-4 flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={range === r.id}
            onClick={() => { setRange(r.id); setError(null); }}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition active:scale-[0.98] ${
              range === r.id ? "bg-ink text-surface" : "text-ink-soft ring-1 ring-line hover:bg-sunken hover:text-ink"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>
      {range === "pick" && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm text-ink-soft">
            From
            <input
              type="date"
              value={picked.first}
              max={picked.last}
              onChange={(e) => e.target.value && setPicked({ ...picked, first: e.target.value })}
              className="mt-1 block rounded-full bg-raised px-3.5 py-2 text-[15px] text-ink ring-1 ring-line outline-none focus:ring-accent"
            />
          </label>
          <label className="text-sm text-ink-soft">
            To
            <input
              type="date"
              value={picked.last}
              min={picked.first}
              max={today}
              onChange={(e) => e.target.value && setPicked({ ...picked, last: e.target.value })}
              className="mt-1 block rounded-full bg-raised px-3.5 py-2 text-[15px] text-ink ring-1 ring-line outline-none focus:ring-accent"
            />
          </label>
          {!valid && <p className="pb-2 text-sm text-red-700 dark:text-red-400">Pick up to {MAX_DAYS} days, ending today or earlier.</p>}
        </div>
      )}

      <div className="mt-6 rounded-[24px] bg-accent-soft p-6 text-accent-soft-ink md:p-8">
        {pending ? (
          <div className="space-y-3" aria-live="polite">
            <p className="text-sm font-medium">Lifelog is reading {about}...</p>
            {[96, 88, 70].map((w) => (
              <div key={w} className="h-4 rounded-full bg-current opacity-15 motion-safe:animate-pulse" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : current ? (
          <motion.div key={`${first}-${last}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <ReflectionBody reflection={current} />
            <button
              onClick={write}
              className="mt-6 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-current/30 transition hover:bg-white/40 dark:hover:bg-white/10"
            >
              <ArrowsClockwise size={16} aria-hidden /> Rewrite with the latest
            </button>
          </motion.div>
        ) : (
          <div>
            <Quotes size={28} weight="fill" aria-hidden />
            <p className="mt-3 max-w-[50ch] font-display text-xl font-medium leading-snug">
              {hasJournal
                ? `Lifelog can read back over ${about} and tell you what it noticed.`
                : "Once you've journaled a few days, Lifelog can look back over them with you."}
            </p>
            {hasJournal && (
              <button
                onClick={write}
                disabled={!valid}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98] disabled:opacity-50"
              >
                <Sparkle size={16} weight="fill" aria-hidden /> Write this look back
              </button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium">
            {error}
          </p>
        )}
      </div>

      {past.length > 0 && (
        <details className="mt-4 rounded-[24px] bg-sunken p-5">
          <summary className="cursor-pointer list-none font-medium">Earlier look backs ({past.length})</summary>
          <div className="mt-4 divide-y divide-line">
            {past.map((r) => (
              <div key={`${r.first_day}-${r.last_day}`} className="py-5 first:pt-0">
                <p className="mb-2 text-sm font-medium text-ink-faint">
                  {shortDay(r.first_day)} to {shortDay(r.last_day)}
                </p>
                <ReflectionBody reflection={r} />
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function ReflectionBody({ reflection }: { reflection: Reflection }) {
  const { summary, themes, mood, wins, carry_forward } = reflection.content;
  return (
    <div>
      <p className="max-w-[60ch] font-display text-xl font-medium leading-snug">{summary}</p>
      {themes.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {themes.map((t) => (
            <li key={t} className="rounded-full bg-white/60 px-3 py-1 text-sm font-medium dark:bg-white/10">
              {t}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        {mood && <Block title="Mood">{mood}</Block>}
        {wins.length > 0 && (
          <Block title="Wins">
            <ul className="space-y-1">{wins.map((w) => <li key={w}>{w}</li>)}</ul>
          </Block>
        )}
        {carry_forward.length > 0 && (
          <Block title="Carry forward">
            <ul className="space-y-1">{carry_forward.map((c) => <li key={c}>{c}</li>)}</ul>
          </Block>
        )}
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="mt-1 text-[15px] leading-relaxed opacity-90">{children}</div>
    </div>
  );
}
