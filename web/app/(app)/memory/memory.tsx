"use client";

import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  Brain,
  CaretDown,
  CaretRight,
  CaretUpDown,
  Check,
  HandPalm,
  PencilSimple,
  Trash,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Bubble from "@/components/bubble";
import type { Fact, Interest } from "@/lib/backend";
import { relative, shortDate, todayIn } from "@/lib/format";
import { hue } from "@/lib/hues";
import { EASE_OUT, stagger } from "@/lib/motion";
import { editFact, forgetFact, forgetInterest, setInterestStatus, type Result } from "../../actions";
import Noticed from "./noticed";
import { DayDots, DayStrip, KINDS, Kind, Said, count, daySpan } from "./parts";

type Only = "all" | Exclude<Fact["category"], "fact">;

const SHOWN = 3; // details under a row before "Show more"
const ACTION_ROW = "flex min-h-11 w-full items-center gap-2.5 text-left text-body transition-opacity active:opacity-55";
const STRENGTH = {
  mentioned: ["Mentioned", "Came up on fewer than 3 days"],
  recurring: ["Recurring", "Came up on 3 or more days"],
  established: ["Established", "Came up on 3 or more days, spread over at least two weeks"],
} as const;

export default function Memory({ interests, timezone, now }: { interests: Interest[]; timezone: string; now: string }) {
  const [only, setOnly] = useState<Only>("all");
  if (interests.length === 0) return <NothingYet />;

  const today = todayIn(timezone, new Date(now));
  const span = daySpan(interests, today);
  const live = interests.filter((i) => i.status !== "dropped");
  const things = live.filter((i) => i.kind === "interest");
  const people = live.filter((i) => i.kind === "person");
  const dropped = interests.filter((i) => i.status === "dropped");
  const matches = (list: Interest[]) => (only === "all" ? list : list.filter((i) => i.facts.some((f) => f.category === only)));
  // An inset grouped list, one row per thing or person; a row opens in place to show what Lifelog knows.
  const rows = (list: Interest[]) => (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
      className="grouped"
    >
      {list.map((interest) => (
        <InterestRow key={interest.id} interest={interest} span={span} only={only} timezone={timezone} now={now} />
      ))}
    </motion.div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-10">
        <Hello interests={interests} span={span} today={today} timezone={timezone} />
        <Noticed interests={interests} span={span} timezone={timezone} today={today} />

        <section aria-labelledby="things-heading">
          <Heading id="things-heading" title="Things you're into">
            {things.length > 0
              ? "What you do, follow and work on. Tap a detail to see what you said."
              : "Everything I knew about is in the stopped pile. Chat a bit and new things will show up here."}
          </Heading>
          <Filter only={only} setOnly={setOnly} facts={live.flatMap((i) => i.facts)} />
          {matches(things).length > 0 ? rows(matches(things)) : things.length > 0 && <Empty>Nothing like that about your things yet.</Empty>}
        </section>

        <section aria-labelledby="people-heading">
          <Heading id="people-heading" title="People in your life">
            {people.length > 0
              ? "What you've told me about them stays with them, never mixed into what I know about you."
              : "When you talk about someone, they get their own place here, with what you've said about them."}
          </Heading>
          {matches(people).length > 0 ? rows(matches(people)) : people.length > 0 && <Empty>Nothing like that about the people yet.</Empty>}
        </section>

        <section aria-labelledby="stopped-heading">
          <Heading id="stopped-heading" title="Things you've stopped">
            {dropped.length > 0
              ? "You told me you stopped these, so I don't ask about them. Bring one back if you pick it up again."
              : "Nothing here. If you quit something, tap “I stopped doing this” on it and I'll stop asking about it."}
          </Heading>
          {dropped.length > 0 && rows(dropped)}
        </section>
      </div>
    </MotionConfig>
  );
}

function Hello({ interests, span, today, timezone }: { interests: Interest[]; span: string[]; today: string; timezone: string }) {
  const live = interests.filter((i) => i.status !== "dropped");
  const days = [...new Set(interests.flatMap((i) => i.days))].sort();
  const facts = live.flatMap((i) => i.facts);
  const quoted = facts.filter((f) => f.quote).length;
  const things = live.filter((i) => i.kind === "interest").length;
  const people = live.length - things;
  const kept = [
    things > 0 && count(things, "thing you do", "things you do"),
    people > 0 && count(people, "person in your life", "people in your life"),
  ].filter(Boolean);
  const words =
    quoted === 0 ? "" : quoted < facts.length ? `, ${quoted} of them in your own words` : facts.length > 1 ? ", every one in your own words" : ", in your own words";

  const lines = [
    days.length > 1
      ? `Since ${shortDate(`${days[0]}T12:00:00Z`, timezone)}, you've told me about your life on ${days.length} different days.`
      : "We've only just started talking.",
    kept.length > 0 && `I remember ${kept.join(" and ")}${facts.length > 0 ? `: ${count(facts.length, "detail")}${words}.` : "."}`,
    "Tap anything to see what you said. If I got something wrong, fix it or tell me to forget it.",
  ].filter((l): l is string => Boolean(l));

  return (
    <div className="space-y-6">
      <Said lines={lines} />
      {days.length > 0 && <DayStrip interests={interests} span={span} today={today} />}
    </div>
  );
}

/** Which details to show. One choice of four with long names, so a pop-up menu (the system one) rather than segments. */
function Filter({ only, setOnly, facts }: { only: Only; setOnly: (o: Only) => void; facts: Fact[] }) {
  const options = (["goal", "belief", "preference"] as const)
    .map((c) => ({ value: c, label: KINDS[c].filter, n: facts.filter((f) => f.category === c).length }))
    .filter((o) => o.n > 0);
  if (options.length === 0) return null;

  return (
    <label className="relative mb-3 inline-flex items-center rounded-full bg-sunken text-accent transition-opacity active:opacity-55">
      <span className="sr-only">Show</span>
      <select
        value={only}
        onChange={(e) => setOnly(e.target.value as Only)}
        className="min-h-8 max-w-[11rem] cursor-pointer appearance-none truncate bg-transparent py-1 pl-3.5 pr-8 text-callout font-semibold outline-none"
      >
        {[{ value: "all" as const, label: "Everything", n: facts.length }, ...options].map(({ value, label, n }) => (
          <option key={value} value={value}>
            {label} ({n})
          </option>
        ))}
      </select>
      <CaretUpDown size={14} weight="bold" aria-hidden className="pointer-events-none absolute right-3" />
    </label>
  );
}

function InterestRow({
  interest,
  span,
  only,
  timezone,
  now,
}: {
  interest: Interest;
  span: string[];
  only: Only;
  timezone: string;
  now: string;
}) {
  const colors = hue(interest.name);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const forgetButton = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const person = interest.kind === "person";
  const dropped = interest.status === "dropped";
  const relation = person ? interest.facts.find((f) => f.key === "relation") : undefined;
  const facts = interest.facts
    .filter((f) => only === "all" || f.category === only)
    .sort((a, b) => b.learned_at.localeCompare(a.learned_at)); // newest first
  const [badge, meaning] = dropped ? ["Stopped", "You told me you stopped"] : interest.status === "fading" ? ["Quiet lately", "Hasn't come up for a while"] : STRENGTH[interest.strength];

  const run = (action: () => Promise<Result>) =>
    start(async () => {
      const result = await action();
      setError(result.ok ? null : result.error);
    });
  const keep = () => {
    setConfirming(false);
    forgetButton.current?.focus();
  };

  return (
    <div className={`transition-opacity ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen(!open)}
        className="row pressable hover:bg-sunken"
      >
        {person ? (
          <span aria-hidden className={`grid size-[1.875rem] shrink-0 place-items-center rounded-full text-subhead font-semibold ${colors.chip}`}>
            {interest.name[0].toUpperCase()}
          </span>
        ) : (
          <span aria-hidden className={`grid size-[1.875rem] shrink-0 place-items-center ${colors.label}`}>
            <span className="size-3 rounded-full bg-current" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body capitalize text-ink">{interest.name}</span>
          <span title={meaning} className="block truncate text-subhead text-ink-faint">
            {relation && `Your ${relation.value} · `}
            {badge}
          </span>
        </span>
        {facts.length > 0 && (
          <span className="text-body tabular-nums text-ink-faint">
            {facts.length}
            <span className="sr-only"> {facts.length === 1 ? "detail" : "details"}</span>
          </span>
        )}
        <CaretRight size={14} weight="bold" aria-hidden className={`shrink-0 text-ink-faint transition-transform ${open ? "rotate-90" : ""}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panel}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
            className="overflow-hidden"
          >
            <div className="pb-4 pl-[3.625rem] pr-4">
              <p className="text-subhead text-ink-soft">{talkedAbout(interest, timezone, now)}</p>
              <div className={`mt-3 ${colors.label}`}>
                <DayDots days={interest.days} span={span} />
              </div>

              {facts.length > 0 ? (
                <ul className="mt-3 divide-y divide-line border-t border-line">
                  {(all ? facts : facts.slice(0, SHOWN)).map((fact) => (
                    <Detail key={fact.id} fact={fact} history={interest.history} timezone={timezone} labelClass={colors.label} onError={setError} />
                  ))}
                </ul>
              ) : (
                <p className="my-3 text-subhead text-ink-faint">No details yet, only that it comes up.</p>
              )}
              {facts.length > SHOWN && (
                <button
                  type="button"
                  onClick={() => setAll(!all)}
                  className="min-h-11 text-subhead font-semibold text-accent transition-opacity active:opacity-55"
                >
                  {all ? "Show fewer" : `Show ${facts.length - SHOWN} more`}
                </button>
              )}

              {error && (
                <p role="alert" className="my-3 text-footnote text-danger">
                  {error}
                </p>
              )}

              {/* Contacts-style action rows at the foot of the detail: tinted text, the destructive one in red */}
              <div className="divide-y divide-line border-t border-line">
                {person ? null : dropped ? (
                  <button type="button" className={`${ACTION_ROW} text-accent`} onClick={() => run(() => setInterestStatus(interest.id, "active"))}>
                    <ArrowCounterClockwise size={20} aria-hidden />
                    Bring it back
                  </button>
                ) : (
                  <button type="button" className={`${ACTION_ROW} text-accent`} onClick={() => run(() => setInterestStatus(interest.id, "dropped"))}>
                    <HandPalm size={20} aria-hidden />
                    I stopped doing this
                  </button>
                )}
                <button ref={forgetButton} type="button" className={`${ACTION_ROW} text-danger`} onClick={() => setConfirming(true)}>
                  <Trash size={20} aria-hidden />
                  Forget all of this
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirming && (
          <Alert
            title={`Forget ${interest.name}${interest.facts.length > 0 ? ` and ${count(interest.facts.length, "detail")}` : ""}?`}
            confirm="Forget"
            cancel="Keep"
            onConfirm={() => {
              setConfirming(false);
              run(() => forgetInterest(interest.id));
            }}
            onCancel={keep}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** "You've brought it up on 6 days since 8 Oct, most recently 4 days ago": counted from the days, never guessed. */
function talkedAbout(interest: Interest, timezone: string, now: string) {
  const person = interest.kind === "person";
  const n = interest.days.length;
  if (n === 0) return `First came up on ${shortDate(interest.first_seen, timezone)}.`;
  const since = shortDate(`${interest.days[0]}T12:00:00Z`, timezone);
  if (n === 1) return `You've mentioned ${person ? interest.name : "it"} once, on ${since}.`;
  const recently = relative(interest.last_mentioned, timezone, new Date(now));
  return person
    ? `You've talked about ${interest.name} on ${n} days since ${since}, most recently ${recently}.`
    : `You've brought it up on ${n} days since ${since}, most recently ${recently}.`;
}

/** One remembered detail, Contacts style: a small label over the value. Tap it for the words it came from. */
function Detail({
  fact,
  history,
  timezone,
  labelClass,
  onError,
}: {
  fact: Fact;
  history: Interest["history"];
  timezone: string;
  labelClass: string;
  onError: (e: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(fact.value);
  const [pending, start] = useTransition();
  const before = history.filter((h) => h.key === fact.key && h.category === fact.category).sort((a, b) => a.valid_to.localeCompare(b.valid_to)); // oldest first
  const learned = shortDate(fact.learned_at, timezone);

  const save = () =>
    start(async () => {
      if (value.trim() === fact.value) return setEditing(false);
      const result = await editFact(fact.id, value);
      onError(result.ok ? null : result.error);
      if (result.ok) setEditing(false);
    });
  const cancel = () => {
    setValue(fact.value);
    setEditing(false);
  };

  return (
    <li className={`transition-opacity ${pending ? "opacity-60" : ""}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-2 py-2.5 text-left transition-opacity active:opacity-55"
      >
        <span className="min-w-0 flex-1">
          <span className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-footnote ${labelClass}`}>
            {fact.key}
            <Kind category={fact.category} />
          </span>
          <span className="block text-body text-ink">{fact.value}</span>
        </span>
        {before.length > 0 && (
          <span
            title={`Changed ${before.length === 1 ? "once" : `${before.length} times`}`}
            className="mt-0.5 inline-flex items-center gap-0.5 text-footnote tabular-nums text-ink-faint"
          >
            <ArrowsClockwise size={13} aria-hidden />
            {before.length}
          </span>
        )}
        <CaretDown size={14} weight="bold" aria-hidden className={`mt-1 shrink-0 text-ink-faint transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
            className="overflow-hidden"
          >
            <div className="pb-3">
              {fact.quote ? (
                <div className="flex flex-col gap-1.5">
                  <p className="self-end text-caption text-ink-faint">You told me on {learned}</p>
                  <Bubble role="user">{fact.quote}</Bubble>
                </div>
              ) : (
                <p className="text-subhead text-ink-soft">Set on {learned}. I don&apos;t have your exact words for this one.</p>
              )}

              {before.length > 0 && (
                <div className="mt-4">
                  <p className="text-footnote font-semibold text-ink-faint">How it changed</p>
                  <ol className={`relative mt-2 space-y-2.5 pl-5 ${labelClass}`}>
                    <motion.span
                      aria-hidden
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.25, delay: 0.1, ease: EASE_OUT }}
                      className="absolute bottom-3 left-[4px] top-2 w-px origin-top bg-current opacity-30"
                    />
                    {[...before.map((h) => ({ ...h, when: range(h.learned_at, h.valid_to, timezone) })), { ...fact, when: `Now, since ${learned}` }].map(
                      (v, i) => (
                        <motion.li
                          key={v.id}
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.25, delay: 0.15 + stagger(i), ease: EASE_OUT }}
                          className="relative"
                        >
                          <span className={`absolute -left-5 top-1.5 size-[9px] rounded-full bg-current ${v.id === fact.id ? "" : "opacity-40"}`} />
                          <p className={`text-subhead ${v.id === fact.id ? "font-semibold text-ink" : "text-ink-soft"}`}>{v.value}</p>
                          <p className="text-caption text-ink-faint">{v.when}</p>
                        </motion.li>
                      ),
                    )}
                  </ol>
                </div>
              )}

              {editing ? (
                <div className="mt-4">
                  <label htmlFor={`fact-${fact.id}`} className="text-footnote text-ink-soft">
                    Correct {fact.key}
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      id={`fact-${fact.id}`}
                      autoFocus
                      value={value}
                      maxLength={500}
                      enterKeyHint="done"
                      onChange={(e) => setValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") save();
                        if (e.key === "Escape") cancel();
                      }}
                      className="field min-w-0 flex-1 [--field-bg:var(--surface-sunken)]"
                    />
                    <button type="button" aria-label="Save" title="Save" onClick={save} disabled={pending || !value.trim()} className="icon-btn">
                      <Check size={18} weight="bold" />
                    </button>
                    <button type="button" aria-label="Cancel" title="Cancel" onClick={cancel} className="icon-btn">
                      <X size={18} weight="bold" />
                    </button>
                  </div>
                  <p className="mt-1.5 text-footnote text-ink-faint">I&apos;ll keep your fix and drop the quote, since those words won&apos;t match it.</p>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <button type="button" className="btn btn-gray btn-sm" onClick={() => setEditing(true)}>
                    <PencilSimple size={17} aria-hidden />
                    Fix this
                  </button>
                  <button
                    type="button"
                    className="btn btn-gray btn-sm text-danger"
                    onClick={() => start(async () => { const r = await forgetFact(fact.id); onError(r.ok ? null : r.error); })}
                  >
                    <X size={17} aria-hidden />
                    Forget this
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/** "8 Oct to 10 Oct", or "On 17 Oct" when it changed again the same day. */
function range(from: string, to: string, timezone: string) {
  const [a, b] = [shortDate(from, timezone), shortDate(to, timezone)];
  return a === b ? `On ${a}` : `${a} to ${b}`;
}

/** The iOS alert: a small centred panel over a dim scrim, the destructive choice on top. Esc or the scrim cancels. */
function Alert({
  title,
  confirm,
  cancel,
  onConfirm,
  onCancel,
}: {
  title: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center p-4" onKeyDown={(e) => e.key === "Escape" && onCancel()}>
      <motion.div
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
        onClick={onCancel}
        className="absolute inset-0 bg-black/30"
      />
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={id}
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15, ease: EASE_OUT } }}
        className="material relative w-[17rem] rounded-[24px] p-5 text-center shadow-float"
      >
        <p id={id} className="text-headline">
          {title}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" onClick={onConfirm} className="btn btn-danger btn-sm w-full">
            {confirm}
          </button>
          <button type="button" autoFocus onClick={onCancel} className="btn btn-gray btn-sm w-full">
            {cancel}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

function Heading({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <h2 id={id} className="text-title-2">
        {title}
      </h2>
      <p className="mt-1 max-w-[60ch] text-subhead text-ink-soft">{children}</p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="card px-4 py-3 text-subhead text-ink-soft">{children}</p>;
}

function NothingYet() {
  return (
    <div className="flex flex-col items-center px-4 py-16 text-center">
      <Brain size={44} weight="light" aria-hidden className="text-ink-faint" />
      <h2 className="mt-4 text-title-3">I don&apos;t know anything about you yet.</h2>
      <p className="mt-2 max-w-[34ch] text-subhead text-ink-soft">
        Tell me about your day. The things you care about, and the people in your life, will show up here in your own words.
      </p>
      <Link href="/chat/new" className="btn btn-tinted mt-6">
        Go to chat
      </Link>
    </div>
  );
}
