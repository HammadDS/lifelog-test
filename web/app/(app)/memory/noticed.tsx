"use client";

import { CaretLeft, CaretRight, HandPalm } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useState, useTransition } from "react";
import Bubble from "@/components/bubble";
import type { Fact, Interest } from "@/lib/backend";
import { addDays, dayKey, shortDate } from "@/lib/format";
import { hue } from "@/lib/hues";
import { setInterestStatus } from "../../actions";
import { DayDots, and, count } from "./parts";

type Note = { id: string; tint: string; body: React.ReactNode };

const slide = {
  enter: (dir: number) => ({ x: dir * 48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir * -48, opacity: 0 }),
};

/** A few things worth saying out loud, counted from the memory itself, one card at a time. Tap or swipe for the next. */
export default function Noticed({
  interests,
  span,
  timezone,
  today,
}: {
  interests: Interest[];
  span: string[];
  timezone: string;
  today: string;
}) {
  const [[at, dir], setAt] = useState([0, 1]);
  const notes = notesFrom(interests, span, timezone, today);
  if (notes.length === 0) return null;

  const index = Math.min(at, notes.length - 1); // a card can go away, e.g. after "I stopped doing it"
  const note = notes[index];
  const go = (step: number) => setAt([(index + step + notes.length) % notes.length, step]);

  return (
    <section aria-labelledby="noticed-heading">
      <h2 id="noticed-heading" className="mb-3 font-display text-lg font-semibold tracking-tight">
        Things I noticed
      </h2>
      <div
        className={`relative flex min-h-[25rem] flex-col overflow-hidden rounded-[24px] p-6 ring-1 transition-colors duration-500 ${note.tint}`}
      >
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={note.id}
            custom={dir}
            variants={slide}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            drag={notes.length > 1 ? "x" : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.25}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60) go(1);
              else if (info.offset.x > 60) go(-1);
            }}
            onTap={(e) => {
              if (notes.length > 1 && !(e.target as Element).closest("button")) go(1);
            }}
            aria-live="polite"
            className="flex flex-1 cursor-pointer select-none flex-col"
          >
            {note.body}
          </motion.div>
        </AnimatePresence>

        {notes.length > 1 && (
          <div className="mt-6 flex items-center justify-between">
            <div className="flex items-center">
              {notes.map((n, i) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setAt([i, i > index ? 1 : -1])}
                  aria-label={`Card ${i + 1} of ${notes.length}`}
                  aria-current={i === index}
                  className="grid h-6 place-items-center px-1"
                >
                  <span className={`block h-1.5 rounded-full bg-ink transition-all ${i === index ? "w-5" : "w-1.5 opacity-25"}`} />
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              <Arrow label="Previous" onClick={() => go(-1)}>
                <CaretLeft size={16} weight="bold" />
              </Arrow>
              <Arrow label="Next" onClick={() => go(1)}>
                <CaretRight size={16} weight="bold" />
              </Arrow>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function notesFrom(interests: Interest[], span: string[], timezone: string, today: string): Note[] {
  const live = interests.filter((i) => i.status !== "dropped");
  const things = live.filter((i) => i.kind === "interest");
  const people = live.filter((i) => i.kind === "person");
  const facts = live.flatMap((i) => i.facts.map((fact) => ({ fact, about: i })));
  const since = (i: Interest) => shortDate(i.days.length ? `${i.days[0]}T12:00:00Z` : i.first_seen, timezone);
  const byDays = (list: Interest[]) => [...list].sort((a, b) => b.days.length - a.days.length);
  const newest = (list: typeof facts) => [...list].sort((a, b) => b.fact.learned_at.localeCompare(a.fact.learned_at))[0];
  const notes: Note[] = [];

  const [top, next] = byDays(things);
  if (top && top.days.length > 1) {
    const colors = hue(top.name);
    notes.push({
      id: "top",
      tint: colors.card,
      body: (
        <>
          <Label className={colors.label}>On your mind most</Label>
          <p className="mt-5 flex items-end gap-2">
            <Big>{top.days.length}</Big>
            <span className="pb-1.5 text-ink-soft">days</span>
          </p>
          <Line>
            You&apos;ve brought up <b className="font-semibold">{top.name}</b> on {top.days.length} days since {since(top)}
            {next && next.days.length < top.days.length ? ", more than anything else." : "."}
          </Line>
          <div className={`mt-auto pt-6 ${colors.label}`}>
            <DayDots days={top.days} span={span} />
          </div>
        </>
      ),
    });
  }

  const changed = facts
    .map(({ fact, about }) => ({ fact, about, before: about.history.filter((h) => h.key === fact.key && h.category === fact.category) }))
    .filter((c) => c.before.length > 0)
    .sort((a, b) => b.before.length - a.before.length)[0];
  if (changed) {
    const colors = hue(changed.about.name);
    const steps = [
      ...[...changed.before]
        .sort((a, b) => a.valid_to.localeCompare(b.valid_to))
        .slice(-2)
        .map((h) => ({ id: h.id, value: h.value, when: `Until ${shortDate(h.valid_to, timezone)}`, now: false })),
      { id: changed.fact.id, value: changed.fact.value, when: `Since ${shortDate(changed.fact.learned_at, timezone)}`, now: true },
    ];
    notes.push({
      id: "changed",
      tint: colors.card,
      body: (
        <>
          <Label className={colors.label}>What changed most</Label>
          <Line>
            Your <b className="font-semibold">{changed.fact.key}</b> ({changed.about.name}) has changed{" "}
            {changed.before.length === 1 ? "once" : `${changed.before.length} times`}.
          </Line>
          <ol className={`relative mt-auto space-y-3 pt-6 pl-6 ${colors.label}`}>
            <motion.span
              aria-hidden
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="absolute bottom-2 left-[5px] top-8 w-px origin-top bg-current opacity-30"
            />
            {steps.map((s, i) => (
              <motion.li
                key={s.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 + i * 0.12 }}
                className="relative"
              >
                <span className={`absolute -left-6 top-1.5 size-[11px] rounded-full bg-current ${s.now ? "" : "opacity-40"}`} />
                <p className={`leading-snug ${s.now ? "line-clamp-2 font-display text-lg font-semibold text-ink" : "line-clamp-1 text-sm text-ink-soft"}`}>
                  {s.value}
                </p>
                <p className="text-xs text-ink-faint">{s.when}</p>
              </motion.li>
            ))}
          </ol>
        </>
      ),
    });
  }

  const goals = facts.filter((f) => f.fact.category === "goal");
  const goal = newest(goals);
  if (goal) {
    notes.push({
      id: "goal",
      tint: "bg-accent-soft ring-accent/20",
      body: (
        <>
          <Label className="text-accent-soft-ink">Something you&apos;re aiming for</Label>
          <p className="mt-5 font-display text-3xl font-semibold leading-tight tracking-tight">{goal.fact.value}</p>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <span className={`rounded-full px-2.5 py-0.5 font-medium ${hue(goal.about.name).chip}`}>{goal.about.name}</span>
            {goals.length > 1 && `One of ${count(goals.length, "goal")} you've told me about.`}
          </p>
          <Quote fact={goal.fact} timezone={timezone} />
        </>
      ),
    });
  }

  const [person, runnerUp] = byDays(people);
  if (person) {
    const colors = hue(person.name);
    const relation = person.facts.find((f) => f.key === "relation");
    notes.push({
      id: "person",
      tint: colors.card,
      body: (
        <>
          <Label className={colors.label}>{people.length > 1 ? "Who comes up most" : "Someone in your life"}</Label>
          <div className="mt-5 flex items-center gap-4">
            <motion.span
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.1 }}
              className={`grid size-16 shrink-0 place-items-center rounded-full font-display text-3xl font-semibold ${colors.chip}`}
            >
              {person.name[0].toUpperCase()}
            </motion.span>
            <div>
              <p className="font-display text-3xl font-semibold tracking-tight">{person.name}</p>
              {relation && <p className="text-sm text-ink-soft">Your {relation.value}</p>}
            </div>
          </div>
          <Line>
            {runnerUp && runnerUp.days.length < person.days.length
              ? `You've talked about ${person.name} on ${count(person.days.length, "day")} since ${since(person)}, more than anyone else.`
              : `You've talked about ${person.name} on ${count(person.days.length, "day")} since ${since(person)}.`}
          </Line>
          <div className={`mt-auto pt-6 ${colors.label}`}>
            <DayDots days={person.days} span={span} />
          </div>
        </>
      ),
    });
  }

  const beliefs = facts.filter((f) => f.fact.category === "belief");
  const belief = newest(beliefs);
  if (belief) {
    const [mostlyAbout] = byCount(beliefs.map((b) => b.about.name));
    notes.push({
      id: "belief",
      tint: "bg-raised ring-line",
      body: (
        <>
          <Label className="text-ink-soft">What you believe</Label>
          <p className="mt-5 flex items-end gap-2">
            <Big>{beliefs.length}</Big>
            <span className="pb-1.5 text-ink-soft">{beliefs.length === 1 ? "belief" : "beliefs"}</span>
          </p>
          <Line>
            {beliefs.length === 1
              ? "You've told me one thing you believe."
              : `You've told me ${beliefs.length} things you believe${
                  mostlyAbout.n > 1 ? `, ${mostlyAbout.n === beliefs.length ? "all" : `${mostlyAbout.n}`} about ${mostlyAbout.name}` : ""
                }. The latest:`}
          </Line>
          <Quote fact={belief.fact} timezone={timezone} />
        </>
      ),
    });
  }

  const fresh = live.filter((i) => dayKey(i.first_seen, timezone) > addDays(today, -7));
  if (fresh.length > 0 && fresh.length < live.length) {
    notes.push({
      id: "new",
      tint: "bg-sunken ring-line",
      body: (
        <>
          <Label className="text-ink-soft">New this week</Label>
          <Line>This week, for the first time, you told me about:</Line>
          <div className="mt-5 flex flex-wrap gap-2">
            {fresh.map((i, n) => (
              <motion.span
                key={i.id}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 22, delay: 0.1 + n * 0.08 }}
                className={`rounded-full px-4 py-2 text-[15px] font-medium ${hue(i.name).chip}`}
              >
                {i.name}
              </motion.span>
            ))}
          </div>
          <p className="mt-auto pt-6 text-sm text-ink-soft">
            First mentioned on {and([...new Set(fresh.map((i) => i.first_seen).sort().map((d) => shortDate(d, timezone)))])}.
          </p>
        </>
      ),
    });
  }

  const quiet = things
    .filter((i) => i.status === "fading" || dayKey(i.last_mentioned, timezone) <= addDays(today, -7))
    .sort((a, b) => a.last_mentioned.localeCompare(b.last_mentioned))[0];
  if (quiet) {
    notes.push({
      id: "quiet",
      tint: "bg-sunken ring-line",
      body: <Quiet interest={quiet} timezone={timezone} />,
    });
  }

  return notes;
}

function byCount(names: string[]) {
  const tally = new Map<string, number>();
  names.forEach((n) => tally.set(n, (tally.get(n) ?? 0) + 1));
  return [...tally].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
}

function Quiet({ interest, timezone }: { interest: Interest; timezone: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Label className="text-ink-soft">Gone quiet</Label>
      <Line>
        You haven&apos;t mentioned <b className="font-semibold">{interest.name}</b> since {shortDate(interest.last_mentioned, timezone)}.
        Still doing it? If not, tell me and I&apos;ll stop asking about it.
      </Line>
      <div className="mt-auto pt-6">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await setInterestStatus(interest.id, "dropped");
              setError(result.ok ? null : result.error);
            })
          }
          className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition active:scale-[0.98] disabled:opacity-60"
        >
          <HandPalm size={16} aria-hidden />
          I stopped doing it
        </button>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </>
  );
}

function Quote({ fact, timezone }: { fact: Fact; timezone: string }) {
  if (!fact.quote) return null;
  return (
    <div className="mt-auto flex flex-col gap-1.5 pt-6">
      <p className="self-end text-xs text-ink-faint">You, on {shortDate(fact.learned_at, timezone)}</p>
      <Bubble role="user">{fact.quote}</Bubble>
    </div>
  );
}

function Label({ className, children }: { className: string; children: React.ReactNode }) {
  return <p className={`text-sm font-medium ${className}`}>{children}</p>;
}

function Big({ children }: { children: React.ReactNode }) {
  return <span className="font-display text-7xl font-semibold leading-none tracking-tight tabular-nums">{children}</span>;
}

function Line({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 max-w-[40ch] text-lg leading-snug text-ink">{children}</p>;
}

function Arrow({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-full text-ink-soft ring-1 ring-black/10 transition hover:bg-black/5 hover:text-ink active:scale-95 dark:ring-white/15 dark:hover:bg-white/10"
    >
      {children}
    </button>
  );
}
