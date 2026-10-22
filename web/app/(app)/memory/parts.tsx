"use client";

import { Heart, Lightbulb, Target } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState } from "react";
import Bubble from "@/components/bubble";
import type { Fact, Interest } from "@/lib/backend";
import { addDays, shortDay } from "@/lib/format";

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

/** A bar per day, as tall as the number of things that came up. Tap or point at one to hear what they were. */
export function DayStrip({ interests, span, today }: { interests: Interest[]; span: string[]; today: string }) {
  const byDay = span.map((d) => interests.filter((i) => i.days.includes(d)));
  const most = Math.max(1, ...byDay.map((b) => b.length));
  const [day, setDay] = useState<string>(); // a day, not an index: the span shifts when something is forgotten
  const busiest = byDay.reduce((best, b, i) => (b.length >= byDay[best].length ? i : best), 0);
  const picked = day && span.includes(day) ? span.indexOf(day) : busiest;
  const names = byDay[picked].map((i) => i.name);
  const when = span[picked] === today ? "Today" : `On ${shortDay(span[picked])}`;

  return (
    <div>
      <p aria-live="polite" className="min-h-16 text-[15px] leading-snug text-ink-soft">
        {names.length > 0 ? (
          <>
            {when} you told me about <span className="font-medium text-ink">{and(names)}</span>.
          </>
        ) : (
          `${when} nothing came up that I kept.`
        )}
      </p>
      <div className={`mt-3 flex h-24 items-end ${span.length > 30 ? "gap-px" : "gap-1"}`}>
        {span.map((d, i) => (
          <button
            key={d}
            type="button"
            onClick={() => setDay(d)}
            onMouseEnter={() => setDay(d)}
            aria-pressed={i === picked}
            aria-label={`${shortDay(d)}: ${count(byDay[i].length, "thing")}`}
            className="group flex h-full min-w-0 flex-1 items-end"
          >
            <motion.span
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.5, delay: 0.3 + i * 0.02, ease: [0.16, 1, 0.3, 1] }}
              style={{ height: `${Math.max(6, (byDay[i].length / most) * 100)}%`, originY: 1 }}
              className={`w-full rounded-full transition-colors ${
                i === picked ? "bg-accent" : byDay[i].length ? "bg-accent/30 group-hover:bg-accent/60" : "bg-line"
              }`}
            />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-ink-faint">
        <span>{shortDay(span[0])}</span>
        <span>Today</span>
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
    <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-soft">
      <Icon size={11} weight="bold" aria-hidden />
      {label}
    </span>
  );
}

/** Lifelog talking: its mark, then its lines as chat bubbles, one after another. */
export function Said({ lines }: { lines: string[] }) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className="mt-1 grid size-9 shrink-0 place-items-center rounded-full bg-accent font-display text-lg font-bold leading-none text-accent-ink"
      >
        l
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {lines.map((line, i) => (
          <motion.div
            key={line}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 + i * 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col"
          >
            <Bubble role="assistant">{line}</Bubble>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
