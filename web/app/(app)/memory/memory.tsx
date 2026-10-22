"use client";

import { ArrowCounterClockwise, ArrowsClockwise, CaretDown, Check, HandPalm, PencilSimple, Trash, X } from "@phosphor-icons/react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useState, useTransition } from "react";
import Bubble from "@/components/bubble";
import type { Fact, Interest } from "@/lib/backend";
import { relative, shortDate, todayIn } from "@/lib/format";
import { hue } from "@/lib/hues";
import { editFact, forgetFact, forgetInterest, setInterestStatus, type Result } from "../../actions";
import Noticed from "./noticed";
import { DayDots, DayStrip, KINDS, Kind, Said, count, daySpan } from "./parts";

type Only = "all" | Exclude<Fact["category"], "fact">;

const SHOWN = 3; // details on a card before "Show more"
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
  const cards = (list: Interest[]) => (
    <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {list.map((interest, i) => (
        <motion.div
          key={interest.id}
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45, delay: Math.min(i, 5) * 0.05, ease: [0.16, 1, 0.3, 1] }}
        >
          <InterestCard interest={interest} span={span} only={only} timezone={timezone} now={now} />
        </motion.div>
      ))}
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-14">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Hello interests={interests} span={span} today={today} timezone={timezone} />
          <Noticed interests={interests} span={span} timezone={timezone} today={today} />
        </div>

        <section aria-labelledby="things-heading">
          <Heading id="things-heading" title="Things you're into">
            {things.length > 0
              ? "What you do, follow and work on. Tap a detail to see what you said."
              : "Everything I knew about is in the stopped pile. Chat a bit and new things will show up here."}
          </Heading>
          <Filter only={only} setOnly={setOnly} facts={live.flatMap((i) => i.facts)} />
          {matches(things).length > 0 ? cards(matches(things)) : things.length > 0 && <Empty>Nothing like that about your things yet.</Empty>}
        </section>

        <section aria-labelledby="people-heading">
          <Heading id="people-heading" title="People in your life">
            {people.length > 0
              ? "What you've told me about them stays with them, never mixed into what I know about you."
              : "When you talk about someone, they get their own place here, with what you've said about them."}
          </Heading>
          {matches(people).length > 0 ? cards(matches(people)) : people.length > 0 && <Empty>Nothing like that about the people yet.</Empty>}
        </section>

        <section aria-labelledby="stopped-heading">
          <Heading id="stopped-heading" title="Things you've stopped">
            {dropped.length > 0
              ? "You told me you stopped these, so I don't ask about them. Bring one back if you pick it up again."
              : "Nothing here. If you quit something, tap “I stopped doing this” on it and I'll stop asking about it."}
          </Heading>
          {dropped.length > 0 && cards(dropped)}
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
    <div className="flex flex-col gap-8">
      <Said lines={lines} />
      {days.length > 0 && (
        <div className="rounded-[24px] bg-raised p-5 ring-1 ring-line">
          <DayStrip interests={interests} span={span} today={today} />
        </div>
      )}
    </div>
  );
}

function Filter({ only, setOnly, facts }: { only: Only; setOnly: (o: Only) => void; facts: Fact[] }) {
  const options = (["goal", "belief", "preference"] as const)
    .map((c) => ({ value: c, label: KINDS[c].filter, Icon: KINDS[c].Icon, n: facts.filter((f) => f.category === c).length }))
    .filter((o) => o.n > 0);
  if (options.length === 0) return null;

  return (
    <div role="group" aria-label="Show" className="mb-6 flex flex-wrap gap-2">
      {[{ value: "all" as const, label: "Everything", Icon: null, n: facts.length }, ...options].map(({ value, label, Icon, n }) => (
        <button
          key={value}
          type="button"
          aria-pressed={only === value}
          onClick={() => setOnly(value)}
          className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium ring-1 transition-colors sm:px-3.5 sm:py-2 sm:text-sm ${
            only === value ? "text-surface ring-transparent" : "bg-raised text-ink-soft ring-line hover:text-ink"
          }`}
        >
          {only === value && (
            <motion.span
              layoutId="memory-filter"
              className="absolute inset-0 rounded-full bg-ink"
              transition={{ type: "spring", stiffness: 400, damping: 32 }}
            />
          )}
          {Icon && <Icon size={14} weight="bold" className="relative" aria-hidden />}
          <span className="relative">{label}</span>
          <span className="relative tabular-nums opacity-60">{n}</span>
        </button>
      ))}
    </div>
  );
}

function InterestCard({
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
  const [confirming, setConfirming] = useState(false);
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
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

  return (
    <article
      className={`rounded-[24px] p-5 ring-1 transition-opacity ${colors.card} ${pending ? "opacity-60" : ""} ${dropped ? "saturate-50" : ""}`}
      aria-busy={pending}
    >
      <header className="flex items-start gap-3">
        {person && (
          <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full font-display text-lg font-semibold ${colors.chip}`}>
            {interest.name[0].toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-display text-xl font-semibold capitalize leading-tight">{interest.name}</h3>
            <span title={meaning} className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${colors.chip}`}>
              {badge}
            </span>
          </div>
          {relation && <p className="text-sm font-medium text-ink">Your {relation.value}</p>}
          <p className="mt-1 text-sm text-ink-soft">{talkedAbout(interest, timezone, now)}</p>
        </div>
      </header>

      <div className={`mt-4 ${colors.label}`}>
        <DayDots days={interest.days} span={span} />
      </div>

      {facts.length > 0 ? (
        <ul className="-mx-2 mt-4 space-y-0.5">
          {(all ? facts : facts.slice(0, SHOWN)).map((fact) => (
            <Detail key={fact.id} fact={fact} history={interest.history} timezone={timezone} labelClass={colors.label} onError={setError} />
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-ink-faint">No details yet, only that it comes up.</p>
      )}
      {facts.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className={`mt-1 rounded-full px-2 py-1 text-sm font-semibold underline-offset-4 hover:underline ${colors.label}`}
        >
          {all ? "Show fewer" : `Show ${facts.length - SHOWN} more`}
        </button>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      <footer className="mt-4 border-t border-black/5 pt-3 dark:border-white/10">
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm">
              Forget {interest.name}
              {interest.facts.length > 0 ? ` and ${count(interest.facts.length, "detail")}` : ""}?
            </p>
            <button
              onClick={() => run(() => forgetInterest(interest.id))}
              className="rounded-full bg-red-700 px-3.5 py-1.5 text-sm font-semibold text-white transition active:scale-[0.98] dark:bg-red-500 dark:text-stone-950"
            >
              Forget
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="rounded-full px-3.5 py-1.5 text-sm font-medium transition hover:bg-black/5 dark:hover:bg-white/10"
            >
              Keep
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1">
            {person ? null : dropped ? (
              <CardAction icon={<ArrowCounterClockwise size={16} />} onClick={() => run(() => setInterestStatus(interest.id, "active"))}>
                Bring it back
              </CardAction>
            ) : (
              <CardAction icon={<HandPalm size={16} />} onClick={() => run(() => setInterestStatus(interest.id, "dropped"))}>
                I stopped doing this
              </CardAction>
            )}
            <CardAction icon={<Trash size={16} />} onClick={() => setConfirming(true)}>
              Forget all of this
            </CardAction>
          </div>
        )}
      </footer>
    </article>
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
    <li
      className={`rounded-2xl transition-colors ${open ? "bg-white/60 ring-1 ring-black/5 dark:bg-white/[0.04] dark:ring-white/10" : ""} ${
        pending ? "opacity-60" : ""
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-2 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
      >
        <span className="min-w-0 flex-1">
          <span className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] font-medium ${labelClass}`}>
            {fact.key}
            <Kind category={fact.category} />
          </span>
          <span className="block text-[15px] leading-snug text-ink">{fact.value}</span>
        </span>
        {before.length > 0 && (
          <span title={`Changed ${before.length === 1 ? "once" : `${before.length} times`}`} className="mt-0.5 inline-flex items-center gap-0.5 text-xs text-ink-faint">
            <ArrowsClockwise size={12} aria-hidden />
            {before.length}
          </span>
        )}
        <CaretDown size={16} aria-hidden className={`mt-0.5 shrink-0 text-ink-faint transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="px-2 pb-3 pt-1">
              {fact.quote ? (
                <div className="flex flex-col gap-1.5">
                  <p className="self-end text-xs text-ink-faint">You told me on {learned}</p>
                  <Bubble role="user">{fact.quote}</Bubble>
                </div>
              ) : (
                <p className="text-sm text-ink-soft">Set on {learned}. I don&apos;t have your exact words for this one.</p>
              )}

              {before.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-medium text-ink-faint">How it changed</p>
                  <ol className={`relative mt-2 space-y-2.5 pl-5 ${labelClass}`}>
                    <motion.span
                      aria-hidden
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.5, delay: 0.1 }}
                      className="absolute bottom-3 left-[4px] top-2 w-px origin-top bg-current opacity-30"
                    />
                    {[...before.map((h) => ({ ...h, when: range(h.learned_at, h.valid_to, timezone) })), { ...fact, when: `Now, since ${learned}` }].map(
                      (v, i) => (
                        <motion.li
                          key={v.id}
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: 0.15 + i * 0.08 }}
                          className="relative"
                        >
                          <span className={`absolute -left-5 top-1.5 size-[9px] rounded-full bg-current ${v.id === fact.id ? "" : "opacity-40"}`} />
                          <p className={`text-sm leading-snug ${v.id === fact.id ? "font-medium text-ink" : "text-ink-soft"}`}>{v.value}</p>
                          <p className="text-xs text-ink-faint">{v.when}</p>
                        </motion.li>
                      ),
                    )}
                  </ol>
                </div>
              )}

              {editing ? (
                <div className="mt-4">
                  <label htmlFor={`fact-${fact.id}`} className="text-[13px] font-medium text-ink-soft">
                    Correct {fact.key}
                  </label>
                  <div className="mt-1 flex items-center gap-1">
                    <input
                      id={`fact-${fact.id}`}
                      autoFocus
                      value={value}
                      maxLength={500}
                      onChange={(e) => setValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") save();
                        if (e.key === "Escape") cancel();
                      }}
                      className="min-w-0 flex-1 rounded-full bg-raised px-3.5 py-1.5 text-[15px] text-ink ring-1 ring-line outline-none focus:ring-accent"
                    />
                    <IconButton label="Save" onClick={save} disabled={pending || !value.trim()}>
                      <Check size={16} weight="bold" />
                    </IconButton>
                    <IconButton label="Cancel" onClick={cancel}>
                      <X size={16} />
                    </IconButton>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-faint">I&apos;ll keep your fix and drop the quote, since those words won&apos;t match it.</p>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap justify-end gap-1">
                  <CardAction icon={<PencilSimple size={16} />} onClick={() => setEditing(true)}>
                    Fix this
                  </CardAction>
                  <CardAction
                    icon={<X size={16} />}
                    onClick={() => start(async () => { const r = await forgetFact(fact.id); onError(r.ok ? null : r.error); })}
                  >
                    Forget this
                  </CardAction>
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

function Heading({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <>
      <h2 id={id} className="font-display text-2xl font-semibold tracking-tight">
        {title}
      </h2>
      <p className="mt-1 mb-6 max-w-[60ch] text-ink-soft">{children}</p>
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="max-w-[55ch] rounded-[24px] bg-sunken p-6 text-ink-soft">{children}</p>;
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-8 place-items-center rounded-full text-ink-soft transition hover:bg-black/5 hover:text-ink active:scale-95 disabled:opacity-40 dark:hover:bg-white/10"
    >
      {children}
    </button>
  );
}

function CardAction({ icon, onClick, children }: { icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-ink-soft transition hover:bg-black/5 hover:text-ink active:scale-[0.98] dark:hover:bg-white/10"
    >
      {icon}
      {children}
    </button>
  );
}

function NothingYet() {
  return (
    <div className="max-w-lg">
      <Said
        lines={[
          "I don't know anything about you yet.",
          "Tell me about your day. The things you care about, and the people in your life, will show up here in your own words.",
        ]}
      />
      <Link
        href="/chat/new"
        className="ml-12 mt-6 inline-flex rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
      >
        Go to chat
      </Link>
    </div>
  );
}
