"use client";

import {
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  HandPalm,
  Lightbulb,
  MoonStars,
  Sparkle,
  Target,
  TrendUp,
  UsersThree,
  type Icon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useState, useTransition } from "react";
import Bubble from "@/components/bubble";
import type { Fact, Interest } from "@/lib/backend";
import { addDays, dayKey, shortDate } from "@/lib/format";
import { hue } from "@/lib/hues";
import { EASE_OUT, SPRING, SPRING_BOUNCY, stagger } from "@/lib/motion";
import { setInterestStatus } from "../../actions";
import { DayDots, and, count } from "./parts";

type Note = { id: string; body: React.ReactNode };

const slide = {
  enter: (dir: number) => ({ x: dir * 48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir * -48, opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }),
};

/**
 * A few things worth saying out loud, counted from the memory itself, as Health-style highlight cards: one at a time,
 * tap or swipe for the next.
 */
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
  // [card, direction, came from a swipe]: a swipe carries momentum, so only then does the next card settle with a bounce
  const [[at, dir, flung], setAt] = useState<[number, number, boolean]>([0, 1, false]);
  const notes = notesFrom(interests, span, timezone, today);
  if (notes.length === 0) return null;

  const index = Math.min(at, notes.length - 1); // a card can go away, e.g. after "I stopped doing it"
  const note = notes[index];
  const go = (step: number, swiped = false) => setAt([(index + step + notes.length) % notes.length, step, swiped]);

  return (
    <section aria-labelledby="noticed-heading">
      <h2 id="noticed-heading" className="mb-3 text-title-2">
        Things I noticed
      </h2>
      <div className="card relative flex min-h-[19rem] flex-col overflow-hidden p-5">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={note.id}
            custom={dir}
            variants={slide}
            initial="enter"
            animate="center"
            exit="exit"
            transition={flung ? SPRING_BOUNCY : SPRING}
            drag={notes.length > 1 ? "x" : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.25}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60 || info.velocity.x < -500) go(1, true);
              else if (info.offset.x > 60 || info.velocity.x > 500) go(-1, true);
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
      </div>

      {notes.length > 1 && (
        <div className="mt-3 flex items-center justify-between">
          <button type="button" aria-label="Previous" title="Previous" onClick={() => go(-1)} className="icon-btn size-8">
            <CaretLeft size={15} weight="bold" />
          </button>
          <div className="flex items-center">
            {notes.map((n, i) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setAt([i, i > index ? 1 : -1, false])}
                aria-label={`Card ${i + 1} of ${notes.length}`}
                aria-current={i === index}
                className="grid size-6 place-items-center"
              >
                <span className={`block size-[7px] rounded-full bg-ink transition-opacity ${i === index ? "" : "opacity-25"}`} />
              </button>
            ))}
          </div>
          <button type="button" aria-label="Next" title="Next" onClick={() => go(1)} className="icon-btn size-8">
            <CaretRight size={15} weight="bold" />
          </button>
        </div>
      )}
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
    notes.push({
      id: "top",
      body: (
        <>
          <Label icon={TrendUp} className="text-sys-blue">
            On your mind most
          </Label>
          <Stat n={top.days.length} unit="days" />
          <Line>
            You&apos;ve brought up <b className="font-semibold">{top.name}</b> on {top.days.length} days since {since(top)}
            {next && next.days.length < top.days.length ? ", more than anything else." : "."}
          </Line>
          <div className={`mt-auto pt-6 ${hue(top.name).label}`}>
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
    const steps = [
      ...[...changed.before]
        .sort((a, b) => a.valid_to.localeCompare(b.valid_to))
        .slice(-2)
        .map((h) => ({ id: h.id, value: h.value, when: `Until ${shortDate(h.valid_to, timezone)}`, now: false })),
      { id: changed.fact.id, value: changed.fact.value, when: `Since ${shortDate(changed.fact.learned_at, timezone)}`, now: true },
    ];
    notes.push({
      id: "changed",
      body: (
        <>
          <Label icon={ArrowsClockwise} className="text-sys-indigo">
            What changed most
          </Label>
          <Line>
            Your <b className="font-semibold">{changed.fact.key}</b> ({changed.about.name}) has changed{" "}
            {changed.before.length === 1 ? "once" : `${changed.before.length} times`}.
          </Line>
          <ol className={`relative mt-auto space-y-3 pt-6 pl-6 ${hue(changed.about.name).label}`}>
            <motion.span
              aria-hidden
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.25, delay: 0.15, ease: EASE_OUT }}
              className="absolute bottom-2 left-[5px] top-8 w-px origin-top bg-current opacity-30"
            />
            {steps.map((s, i) => (
              <motion.li
                key={s.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.25, delay: 0.15 + stagger(i), ease: EASE_OUT }}
                className="relative"
              >
                <span className={`absolute -left-6 top-1.5 size-[11px] rounded-full bg-current ${s.now ? "" : "opacity-40"}`} />
                <p className={s.now ? "line-clamp-2 text-title-3 text-ink" : "line-clamp-1 text-subhead text-ink-soft"}>{s.value}</p>
                <p className="text-caption text-ink-faint">{s.when}</p>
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
      body: (
        <>
          <Label icon={Target} className="text-sys-green">
            Something you&apos;re aiming for
          </Label>
          <p className="mt-3 text-title-2">{goal.fact.value}</p>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-subhead text-ink-soft">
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
      body: (
        <>
          <Label icon={UsersThree} className="text-sys-pink">
            {people.length > 1 ? "Who comes up most" : "Someone in your life"}
          </Label>
          <div className="mt-4 flex items-center gap-4">
            <motion.span
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ ...SPRING, delay: 0.1 }}
              className={`grid size-14 shrink-0 place-items-center rounded-full text-title-2 ${colors.chip}`}
            >
              {person.name[0].toUpperCase()}
            </motion.span>
            <div>
              <p className="text-title-1">{person.name}</p>
              {relation && <p className="text-subhead text-ink-soft">Your {relation.value}</p>}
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
      body: (
        <>
          <Label icon={Lightbulb} className="text-sys-purple">
            What you believe
          </Label>
          <Stat n={beliefs.length} unit={beliefs.length === 1 ? "belief" : "beliefs"} />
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
      body: (
        <>
          <Label icon={Sparkle} className="text-sys-teal">
            New this week
          </Label>
          <Line>This week, for the first time, you told me about:</Line>
          <div className="mt-4 flex flex-wrap gap-2">
            {fresh.map((i, n) => (
              <motion.span
                key={i.id}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ ...SPRING, delay: 0.1 + stagger(n) }}
                className={`rounded-full px-3 py-1.5 text-subhead font-medium ${hue(i.name).chip}`}
              >
                {i.name}
              </motion.span>
            ))}
          </div>
          <p className="mt-auto pt-6 text-footnote text-ink-faint">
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
    notes.push({ id: "quiet", body: <Quiet interest={quiet} timezone={timezone} /> });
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
      <Label icon={MoonStars} className="text-sys-gray">
        Gone quiet
      </Label>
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
          className="btn btn-tinted btn-sm"
        >
          <HandPalm size={17} aria-hidden />
          I stopped doing it
        </button>
        {error && (
          <p role="alert" className="mt-3 text-footnote text-danger">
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
      <p className="self-end text-caption text-ink-faint">You, on {shortDate(fact.learned_at, timezone)}</p>
      <Bubble role="user">{fact.quote}</Bubble>
    </div>
  );
}

/** The card's coloured header line: a glyph and the kind of highlight, in one system colour. */
function Label({ icon: Glyph, className, children }: { icon: Icon; className: string; children: React.ReactNode }) {
  return (
    <p className={`flex items-center gap-1.5 text-subhead font-semibold ${className}`}>
      <Glyph size={18} weight="fill" aria-hidden />
      {children}
    </p>
  );
}

function Stat({ n, unit }: { n: number; unit: string }) {
  return (
    <p className="mt-3 flex items-baseline gap-1.5">
      <span className="text-title-1 tabular-nums">{n}</span>
      <span className="text-subhead font-semibold text-ink-faint">{unit}</span>
    </p>
  );
}

function Line({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 max-w-[40ch] text-body text-ink">{children}</p>;
}
