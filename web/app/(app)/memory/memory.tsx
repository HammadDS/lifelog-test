"use client";

import { ArrowCounterClockwise, Brain, Check, HandPalm, PencilSimple, Trash, X } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { Fact, Interest } from "@/lib/backend";
import { relative, shortDate } from "@/lib/format";
import { hue } from "@/lib/hues";
import { editFact, forgetFact, forgetInterest, setInterestStatus, type Result } from "../../actions";

type Tab = "active" | "dropped";

export default function Memory({ interests, timezone, now }: { interests: Interest[]; timezone: string; now: string }) {
  const [tab, setTab] = useState<Tab>("active");
  const active = interests.filter((i) => i.status !== "dropped");
  const dropped = interests.filter((i) => i.status === "dropped");
  const shown = tab === "active" ? active : dropped;

  if (interests.length === 0) return <NothingYet />;

  return (
    <>
      <div role="tablist" aria-label="Show" className="mb-6 inline-flex rounded-full bg-sunken p-1">
        {(
          [
            ["active", `Remembering (${active.length})`],
            ["dropped", `Dropped (${dropped.length})`],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`relative rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              tab === value ? "text-ink" : "text-ink-faint hover:text-ink"
            }`}
          >
            {tab === value && (
              <motion.span
                layoutId="memory-tab"
                className="absolute inset-0 rounded-full bg-raised shadow-sm ring-1 ring-line"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="max-w-[55ch] rounded-[24px] bg-sunken p-6 text-ink-soft">
          {tab === "dropped"
            ? "Nothing dropped. When you stop doing something, mark it here and Lifelog stops asking about it."
            : "Everything Lifelog knew about is dropped. Chat a bit and new things will show up here."}
        </p>
      ) : (
        <div className="columns-1 gap-4 md:columns-2 xl:columns-3">
          {shown.map((interest, i) => (
            <motion.div
              key={interest.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
              className="mb-4 break-inside-avoid"
            >
              <InterestCard interest={interest} timezone={timezone} now={now} />
            </motion.div>
          ))}
        </div>
      )}
    </>
  );
}

function InterestCard({ interest, timezone, now }: { interest: Interest; timezone: string; now: string }) {
  const colors = hue(interest.name);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dropped = interest.status === "dropped";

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
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold capitalize leading-tight">{interest.name}</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Since {shortDate(interest.first_seen, timezone)}, last mentioned {relative(interest.last_mentioned, timezone, new Date(now))}
          </p>
        </div>
        {interest.status === "fading" && (
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${colors.chip}`}>Quiet lately</span>
        )}
      </header>

      {interest.facts.length > 0 ? (
        <ul className="mt-4 space-y-1">
          {interest.facts.map((fact) => (
            <FactRow key={fact.id} fact={fact} labelClass={colors.label} onError={setError} />
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-ink-faint">No details yet.</p>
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
              {interest.facts.length > 0 ? ` and ${interest.facts.length} details` : ""}?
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
            {dropped ? (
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

function FactRow({ fact, labelClass, onError }: { fact: Fact; labelClass: string; onError: (e: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(fact.value);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      if (value.trim() === fact.value) return setEditing(false);
      const result = await editFact(fact.id, value);
      onError(result.ok ? null : result.error);
      if (result.ok) setEditing(false);
    });

  if (editing) {
    return (
      <li className="py-1.5">
        <label htmlFor={`fact-${fact.id}`} className={`text-[13px] font-medium ${labelClass}`}>
          {fact.key}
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
              if (e.key === "Escape") { setValue(fact.value); setEditing(false); }
            }}
            className="min-w-0 flex-1 rounded-full bg-raised px-3.5 py-1.5 text-[15px] text-ink ring-1 ring-line outline-none focus:ring-accent"
          />
          <IconButton label="Save" onClick={save} disabled={pending || !value.trim()}>
            <Check size={16} weight="bold" />
          </IconButton>
          <IconButton label="Cancel" onClick={() => { setValue(fact.value); setEditing(false); }}>
            <X size={16} />
          </IconButton>
        </div>
      </li>
    );
  }

  return (
    <li className={`group flex items-start gap-2 rounded-2xl py-1.5 ${pending ? "opacity-60" : ""}`}>
      <div className="min-w-0 flex-1">
        <p className={`text-[13px] font-medium ${labelClass}`}>{fact.key}</p>
        <p className="text-[15px] leading-snug text-ink">{fact.value}</p>
      </div>
      <div className="flex shrink-0 gap-0.5 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
        <IconButton label={`Edit ${fact.key}`} onClick={() => setEditing(true)}>
          <PencilSimple size={16} />
        </IconButton>
        <IconButton
          label={`Forget ${fact.key}`}
          onClick={() => start(async () => { const r = await forgetFact(fact.id); onError(r.ok ? null : r.error); })}
        >
          <X size={16} />
        </IconButton>
      </div>
    </li>
  );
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
    <div className="max-w-lg rounded-[24px] bg-sunken p-8">
      <Brain size={32} className="text-accent" aria-hidden />
      <p className="mt-4 font-display text-2xl font-semibold tracking-tight">Nothing remembered yet</p>
      <p className="mt-2 leading-relaxed text-ink-soft">
        Tell Lifelog about your day. The things you care about, and the details that matter, will show up here.
      </p>
      <Link
        href="/chat/new"
        className="mt-6 inline-flex rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
      >
        Go to chat
      </Link>
    </div>
  );
}
