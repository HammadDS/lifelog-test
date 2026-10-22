"use client";

import { ArrowRight, CalendarCheck, ChatCircleText, HandWaving, MoonStars, Plant } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import type { Notice } from "@/lib/backend";
import { relative } from "@/lib/format";
import { answerNotice, markNoticesRead, resolveNotice } from "../../actions";

const KIND = {
  follow_up: { icon: ChatCircleText, label: "Following up" },
  decay_check: { icon: Plant, label: "Checking in" },
  quiet: { icon: HandWaving, label: "Saying hello" },
  check_in: { icon: MoonStars, label: "Evening check-in" },
  weekly: { icon: CalendarCheck, label: "Your week" },
} as const;

export default function Notices({ notices, timezone, now }: { notices: Notice[]; timezone: string; now: string }) {
  // Seeing the list counts as reading it; the badge in the nav clears.
  useEffect(() => {
    if (notices.some((n) => !n.read)) void markNoticesRead();
  }, [notices]);

  const waiting = notices.filter((n) => n.status === "pending");
  const earlier = notices.filter((n) => n.status !== "pending");

  if (notices.length === 0) {
    return (
      <div className="max-w-lg rounded-[24px] bg-sunken p-8">
        <HandWaving size={32} className="text-accent" aria-hidden />
        <p className="mt-4 font-display text-2xl font-semibold tracking-tight">Nothing to answer</p>
        <p className="mt-2 leading-relaxed text-ink-soft">
          Lifelog asks one thing a day: how something you mentioned went, like a match on Saturday, or how the day was. On
          Saturdays it also brings a look back at your week.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      {waiting.length > 0 && (
        <section aria-labelledby="waiting">
          <h2 id="waiting" className="mb-4 font-display text-xl font-semibold">
            Waiting for you
          </h2>
          <ul className="flex flex-col gap-3">
            {waiting.map((n, i) => (
              <motion.li key={n.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card notice={n} timezone={timezone} now={now} />
              </motion.li>
            ))}
          </ul>
        </section>
      )}
      {earlier.length > 0 && (
        <section aria-labelledby="earlier">
          <h2 id="earlier" className="mb-4 font-display text-xl font-semibold">
            Earlier
          </h2>
          <ul className="flex flex-col gap-2">
            {earlier.map((n) => (
              <li key={n.id}>
                <Card notice={n} timezone={timezone} now={now} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Card({ notice, timezone, now }: { notice: Notice; timezone: string; now: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { icon: Icon, label } = KIND[notice.kind];
  const open = notice.status === "pending";

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const result = await fn();
      setError(result.ok ? null : (result.error ?? "Something went wrong."));
    });

  return (
    <article
      className={`rounded-[24px] p-5 ring-1 transition ${
        open ? "bg-raised ring-line" : "bg-transparent ring-transparent"
      } ${pending ? "opacity-60" : ""}`}
      aria-busy={pending}
    >
      <div className="flex items-start gap-4">
        <span
          className={`relative grid size-11 shrink-0 place-items-center rounded-full ${
            open ? "bg-accent-soft text-accent-soft-ink" : "bg-sunken text-ink-faint"
          }`}
        >
          <Icon size={22} weight="fill" aria-hidden />
          {open && !notice.read && (
            <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-accent ring-2 ring-raised">
              <span className="sr-only">New</span>
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-ink-faint">
            {label}, {relative(notice.deliver_at, timezone, new Date(now))}
          </p>
          <p className={`mt-1 font-display leading-snug ${open ? "text-xl font-medium" : "text-lg text-ink-soft"}`}>{notice.question}</p>
          <p className="mt-1 text-sm text-ink-soft">{notice.reason}</p>

          {open ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => run(() => answerNotice(notice.id))}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
              >
                {notice.kind === "weekly" ? "See my week" : "Answer"} <ArrowRight size={14} weight="bold" aria-hidden />
              </button>
              {notice.kind === "decay_check" && (
                <>
                  <button
                    onClick={() => run(() => resolveNotice(notice.id, "still"))}
                    className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line transition hover:bg-sunken"
                  >
                    Still at it
                  </button>
                  <button
                    onClick={() => run(() => resolveNotice(notice.id, "stopped"))}
                    className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line transition hover:bg-sunken"
                  >
                    I&apos;ve stopped
                  </button>
                </>
              )}
              <button
                onClick={() => run(() => resolveNotice(notice.id, "dismiss"))}
                className="rounded-full px-4 py-2 text-sm font-medium text-ink-soft transition hover:bg-sunken hover:text-ink"
              >
                Not now
              </button>
            </div>
          ) : notice.status === "answered" && notice.kind === "weekly" ? (
            <Link href="/home#reflection-heading" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
              See your week <ArrowRight size={14} weight="bold" aria-hidden />
            </Link>
          ) : notice.status === "answered" && notice.conversation_id ? (
            <Link href={`/chat/${notice.conversation_id}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
              Open the chat <ArrowRight size={14} weight="bold" aria-hidden />
            </Link>
          ) : (
            <p className="mt-2 text-sm text-ink-faint">{notice.status === "answered" ? "Answered" : "Skipped"}</p>
          )}
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
