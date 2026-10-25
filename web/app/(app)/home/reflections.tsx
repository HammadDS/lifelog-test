"use client";

import { ArrowRight, ArrowsClockwise, CaretRight, Check, Quotes, Sparkle } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState, useTransition } from "react";
import { writeReflection } from "@/app/actions";
import type { Reflection } from "@/lib/backend";
import { addDays, mondayOf, shortDay } from "@/lib/format";

const MAX_DAYS = 31;
// short: what fits a five-way segmented control on a phone; the full label shows from the sm breakpoint.
const RANGES = [
  { id: "week", label: "This week", short: "Week", about: "your week" },
  { id: "3", label: "Last 3 days", short: "3 days", about: "the last 3 days" },
  { id: "14", label: "Last 14 days", short: "14 days", about: "the last 14 days" },
  { id: "30", label: "Last 30 days", short: "30 days", about: "the last 30 days" },
  { id: "pick", label: "Pick dates", short: "Pick", about: "those days" },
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
      <h2 id="reflection-heading" className="text-title-3">
        Looking back
      </h2>
      <p className="mt-1 text-subhead text-ink-soft">
        {shortDay(first)} to {shortDay(last)}
      </p>

      <div role="group" aria-label="Which days" className="segmented mt-3 flex w-full">
        {RANGES.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={range === r.id}
            onClick={() => { setRange(r.id); setError(null); }}
            className={`segment px-1 sm:px-3.5 ${range === r.id ? "segment-on" : ""}`}
          >
            <span className="sm:hidden">{r.short}</span>
            <span className="hidden sm:inline">{r.label}</span>
          </button>
        ))}
      </div>
      {range === "pick" && (
        <>
          <div className="grouped mt-3">
            <label className="row">
              <span className="flex-1">From</span>
              <input
                type="date"
                value={picked.first}
                max={picked.last}
                onChange={(e) => e.target.value && setPicked({ ...picked, first: e.target.value })}
                className="rounded-full bg-sunken px-3 py-1 text-body text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>
            <label className="row">
              <span className="flex-1">To</span>
              <input
                type="date"
                value={picked.last}
                min={picked.first}
                max={today}
                onChange={(e) => e.target.value && setPicked({ ...picked, last: e.target.value })}
                className="rounded-full bg-sunken px-3 py-1 text-body text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>
          </div>
          {!valid && <p className="section-note text-danger">Pick up to {MAX_DAYS} days, ending today or earlier.</p>}
        </>
      )}

      <div className="card mt-3 p-5">
        {pending ? (
          <div className="space-y-3" aria-live="polite">
            <p className="text-subhead text-ink-faint">Lifelog is reading {about}...</p>
            {[96, 88, 70].map((w) => (
              <div key={w} className="h-4 rounded-full bg-sunken motion-safe:animate-pulse" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : current ? (
          <motion.div key={`${first}-${last}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <ReflectionBody reflection={current} />
            <button onClick={write} className="btn btn-plain btn-sm mt-4 -ml-2">
              <ArrowsClockwise size={16} aria-hidden /> Rewrite with the latest
            </button>
          </motion.div>
        ) : (
          <div>
            <Quotes size={28} weight="fill" className="text-accent" aria-hidden />
            <p className="mt-2 max-w-[50ch] text-headline">
              {hasJournal
                ? `Lifelog can read back over ${about} and tell you what it noticed.`
                : "Once you've journaled a few days, Lifelog can look back over them with you."}
            </p>
            {hasJournal && (
              <button onClick={write} disabled={!valid} className="btn btn-tinted mt-4">
                <Sparkle size={16} weight="fill" aria-hidden /> Write this look back
              </button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 text-footnote text-danger">
            {error}
          </p>
        )}
      </div>

      {past.length > 0 && (
        <details className="group card mt-3 overflow-hidden">
          <summary className="row pressable cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="flex-1">Earlier look backs</span>
            <span className="text-body text-ink-faint tabular-nums">{past.length}</span>
            <CaretRight size={14} weight="bold" className="text-ink-faint transition-transform group-open:rotate-90" aria-hidden />
          </summary>
          <div className="divide-y divide-line border-t border-line px-5">
            {past.map((r) => (
              <div key={`${r.first_day}-${r.last_day}`} className="py-5">
                <p className="mb-2 text-footnote font-semibold uppercase tracking-[0.02em] text-ink-faint">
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

/** The look back as a reading card: the summary, its themes as chips, then mood, wins and what to carry forward. */
function ReflectionBody({ reflection }: { reflection: Reflection }) {
  const { summary, themes, mood, wins, carry_forward } = reflection.content;
  return (
    <div>
      <p className="max-w-[65ch] text-body leading-relaxed">{summary}</p>
      {themes.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {themes.map((t) => (
            <li key={t} className="rounded-full bg-sunken px-3 py-1.5 text-subhead">
              {t}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 grid gap-5 md:grid-cols-3">
        {mood && <Block title="Mood">{mood}</Block>}
        {wins.length > 0 && (
          <Block title="Wins">
            <ul className="space-y-1.5">
              {wins.map((w) => (
                <li key={w} className="flex gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-sys-green" aria-hidden />
                  {w}
                </li>
              ))}
            </ul>
          </Block>
        )}
        {carry_forward.length > 0 && (
          <Block title="Carry forward">
            <ul className="space-y-1.5">
              {carry_forward.map((c) => (
                <li key={c} className="flex gap-2">
                  <ArrowRight size={16} weight="bold" className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />
                  {c}
                </li>
              ))}
            </ul>
          </Block>
        )}
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-footnote font-semibold uppercase tracking-[0.02em] text-ink-faint">{title}</h3>
      <div className="mt-1.5 text-subhead leading-relaxed text-ink-soft">{children}</div>
    </div>
  );
}
