"use client";

import { Heart, Lightbulb, Target } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState } from "react";
import Bubble from "@/components/bubble";
import type { Fact, Interest } from "@/lib/backend";
import { addDays, shortDay } from "@/lib/format";
import { EASE_OUT, stagger } from "@/lib/motion";

// Pieces shared by the Memory page and the cards Lifelog shows on it.

const WINDOW = 60; // days; more than this and the dots smear together on a phone

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const and = (items: string[]) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);

/** Every day from the first one anything came up (at most WINDOW days back) to today, so every strip shares one axis. */
export function daySpan(interests: Interest[], today: string) {
  const earliest = addDays(today, -(WINDOW - 1));
  const first = interests.flatMap((i) => i.days).reduce((a, d) => (d < a ? d : a), today);
  const span: string[] = [];
  for (let d = first > earliest ? first : earliest; d <= today; d = addDays(d, 1)) span.push(d);
  return span;
}

/** One dot per day of the span, filled on the days this came up. Colored by the text color around it. */
export function DayDots({ days, span }: { days: string[]; span: string[] }) {
  const on = new Set(days);
  return (
    <div
      className={`grid ${span.length > 30 ? "gap-px" : "gap-[3px]"}`}
      style={{ gridTemplateColumns: `repeat(${span.length}, minmax(0, 1fr))` }}
      aria-hidden
    >
      {span.map((d) => (
        <span key={d} className="grid place-items-center">
          <span className={`aspect-square w-full max-w-2.5 rounded-full bg-current ${on.has(d) ? "" : "opacity-15"}`} />
        </span>
      ))}
    </div>
  );
}

/**
 * A Health-style chart card: a bar per day, as tall as the number of things that came up, on a hairline baseline with
 * the scale at the right. Tap or point at one to hear what they were.
 */
export function DayStrip({ interests, span, today }: { interests: Interest[]; span: string[]; today: string }) {
  const byDay = span.map((d) => interests.filter((i) => i.days.includes(d)));
  const most = Math.max(1, ...byDay.map((b) => b.length));
  const [day, setDay] = useState<string>(); // a day, not an index: the span shifts when something is forgotten
  const busiest = byDay.reduce((best, b, i) => (b.length >= byDay[best].length ? i : best), 0);
  const picked = day && span.includes(day) ? span.indexOf(day) : busiest;
  const names = byDay[picked].map((i) => i.name);
  const when = span[picked] === today ? "Today" : `On ${shortDay(span[picked])}`;
  const dense = span.length > 30;

  return (
    <div className="card p-4">
      <p className="text-footnote font-semibold uppercase text-ink-faint">Things per day</p>
      <p aria-live="polite" className="mt-1 min-h-[2.66rem] text-subhead text-ink-soft">
        {names.length > 0 ? (
          <>
            {when} you told me about <span className="font-semibold text-ink">{and(names)}</span>.
          </>
        ) : (
          `${when} nothing came up that I kept.`
        )}
      </p>
      <div className="mt-4 flex gap-2">
        <div className="min-w-0 flex-1">
          <div className={`relative flex h-28 items-end border-b border-line ${dense ? "gap-px" : "gap-1"}`}>
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-line" />
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-line" />
            {span.map((d, i) => {
              const n = byDay[i].length;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDay(d)}
                  onMouseEnter={() => setDay(d)}
                  aria-pressed={i === picked}
                  aria-label={`${shortDay(d)}: ${count(n, "thing")}`}
                  className="group relative flex h-full min-w-0 flex-1 items-end justify-center"
                >
                  <motion.span
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: 0.25, delay: 0.15 + i * 0.005, ease: EASE_OUT }} // at most WINDOW bars: one sweep under 0.3 s
                    style={{ height: n ? `${Math.max(6, (n / most) * 100)}%` : i === picked ? "3px" : 0, originY: 1 }}
                    className={`w-full max-w-5 transition-colors ${dense ? "rounded-t-[2px]" : "rounded-t-[5px]"} ${
                      i === picked ? "bg-accent" : "bg-accent/35 group-hover:bg-accent/60"
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-caption text-ink-faint">
            <span>{shortDay(span[0])}</span>
            <span className="font-semibold text-accent">Today</span>
          </div>
        </div>
        <div aria-hidden className="flex h-28 flex-col justify-between text-caption-2 tabular-nums text-ink-faint">
          <span className="-translate-y-1/2">{most}</span>
          <span className="translate-y-1/2">0</span>
        </div>
      </div>
    </div>
  );
}

export const KINDS = {
  goal: { Icon: Target, label: "goal", filter: "What you want" },
  belief: { Icon: Lightbulb, label: "belief", filter: "What you believe" },
  preference: { Icon: Heart, label: "preference", filter: "How you like things" },
} as const;

/** "goal", "belief" or "preference", with an icon; plain facts get no mark. */
export function Kind({ category }: { category: Fact["category"] }) {
  if (category === "fact") return null;
  const { Icon, label } = KINDS[category];
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-caption-2 font-medium text-ink-soft">
      <Icon size={11} weight="bold" aria-hidden />
      {label}
    </span>
  );
}

/** Lifelog talking, as in a group chat: its lines as bubbles one after another, its mark beside the last one. */
export function Said({ lines }: { lines: string[] }) {
  return (
    <div className="flex items-end gap-2">
      <span
        aria-hidden
        className="mb-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent pb-0.5 text-headline text-accent-ink"
      >
        l
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {lines.map((line, i) => (
          <motion.div
            key={line}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.1 + stagger(i), ease: EASE_OUT }}
            className="flex flex-col"
          >
            <Bubble role="assistant">{line}</Bubble>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
