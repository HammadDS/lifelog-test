"use client";

import { ArrowsClockwise, Quotes, Sparkle } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState, useTransition } from "react";
import { writeReflection } from "@/app/actions";
import type { Reflection } from "@/lib/backend";
import { addDays, shortDay } from "@/lib/format";

/** This week's look back (write or rewrite it), with earlier weeks folded away below. */
export default function Reflections({ reflections, week, hasJournal }: { reflections: Reflection[]; week: string; hasJournal: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const current = reflections.find((r) => r.week === week);
  const past = reflections.filter((r) => r.week !== week);

  const write = () =>
    start(async () => {
      const result = await writeReflection(week);
      setError(result.ok ? null : result.error);
    });

  return (
    <section aria-labelledby="reflection-heading">
      <h2 id="reflection-heading" className="font-display text-2xl font-semibold tracking-tight">
        Your week, looking back
      </h2>
      <p className="mt-1 text-ink-soft">
        {shortDay(week)} to {shortDay(addDays(week, 6))}
      </p>

      <div className="mt-6 rounded-[24px] bg-accent-soft p-6 text-accent-soft-ink md:p-8">
        {pending ? (
          <div className="space-y-3" aria-live="polite">
            <p className="text-sm font-medium">Lifelog is reading your week...</p>
            {[96, 88, 70].map((w) => (
              <div key={w} className="h-4 rounded-full bg-current opacity-15 motion-safe:animate-pulse" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : current ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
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
                ? "Lifelog can read back over your week and tell you what it noticed."
                : "Once you've journaled a few days, Lifelog can look back over your week with you."}
            </p>
            {hasJournal && (
              <button
                onClick={write}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
              >
                <Sparkle size={16} weight="fill" aria-hidden /> Write this week&apos;s look back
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
          <summary className="cursor-pointer list-none font-medium">Earlier weeks ({past.length})</summary>
          <div className="mt-4 divide-y divide-line">
            {past.map((r) => (
              <div key={r.week} className="py-5 first:pt-0">
                <p className="mb-2 text-sm font-medium text-ink-faint">
                  {shortDay(r.week)} to {shortDay(addDays(r.week, 6))}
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
          <Block title="Carry into next week">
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
