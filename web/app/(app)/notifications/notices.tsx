"use client";

import { ArrowRight, CalendarCheck, ChatCircleText, HandWaving, MoonStars, Plant } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import type { Notice } from "@/lib/backend";
import { relative } from "@/lib/format";
import { EASE_OUT, stagger } from "@/lib/motion";
import { answerNotice, markNoticesRead, resolveNotice } from "../../actions";

// Each kind has its own icon and a system colour for its tile, like each app's icon in Notification Center.
const KIND = {
  follow_up: { icon: ChatCircleText, label: "Following up", tile: "bg-sys-blue" },
  decay_check: { icon: Plant, label: "Checking in", tile: "bg-sys-green" },
  quiet: { icon: HandWaving, label: "Saying hello", tile: "bg-sys-orange" },
  check_in: { icon: MoonStars, label: "Evening check-in", tile: "bg-sys-indigo" },
  weekly: { icon: CalendarCheck, label: "Your week", tile: "bg-sys-red" },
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
      <div className="mx-auto flex max-w-sm flex-col items-center py-12 text-center">
        <HandWaving size={44} weight="light" className="text-ink-faint" aria-hidden />
        <p className="mt-4 text-title-3">Nothing to answer</p>
        <p className="mt-2 text-subhead text-ink-soft">
          Lifelog asks one thing a day: how something you mentioned went, like a match on Saturday, or how the day was. On
          Saturdays it also brings a look back at your week.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {waiting.length > 0 && (
        <section aria-labelledby="waiting">
          <h2 id="waiting" className="mb-3 text-title-3">
            Waiting for you
          </h2>
          <ul className="space-y-3">
            {waiting.map((n, i) => (
              <motion.li key={n.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE_OUT, delay: stagger(i) }}>
                <Card notice={n} timezone={timezone} now={now} />
              </motion.li>
            ))}
          </ul>
        </section>
      )}
      {earlier.length > 0 && (
        <section aria-labelledby="earlier">
          <h2 id="earlier" className="mb-3 text-title-3">
            Earlier
          </h2>
          <ul className="space-y-3">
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
  const { icon: Icon, label, tile } = KIND[notice.kind];
  const open = notice.status === "pending";

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const result = await fn();
      setError(result.ok ? null : (result.error ?? "Something went wrong."));
    });

  return (
    <article className={`card p-4 transition-opacity ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
      {/* Notification Center header: the kind's tile and name, the time on the right. */}
      <div className="flex items-center gap-2">
        <span className={`icon-tile size-5 rounded-[6px] ${open ? tile : "bg-sys-gray"}`}>
          <Icon size={12} weight="fill" aria-hidden />
        </span>
        <p className="min-w-0 flex-1 truncate text-footnote text-ink-faint">{label}</p>
        <p className="shrink-0 text-footnote text-ink-faint tabular-nums">{relative(notice.deliver_at, timezone, new Date(now))}</p>
        {open && !notice.read && (
          <span className="size-2 shrink-0 rounded-full bg-accent">
            <span className="sr-only">New</span>
          </span>
        )}
      </div>
      <p className={`mt-2 text-headline ${open ? "" : "text-ink-soft"}`}>{notice.question}</p>
      <p className="mt-0.5 text-subhead text-ink-soft">{notice.reason}</p>

      {open ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => run(() => answerNotice(notice.id))} className="btn btn-tinted btn-sm">
            {notice.kind === "weekly" ? "See my week" : "Answer"} <ArrowRight size={14} weight="bold" aria-hidden />
          </button>
          {notice.kind === "decay_check" && (
            <>
              <button onClick={() => run(() => resolveNotice(notice.id, "still"))} className="btn btn-gray btn-sm">
                Still at it
              </button>
              <button onClick={() => run(() => resolveNotice(notice.id, "stopped"))} className="btn btn-gray btn-sm">
                I&apos;ve stopped
              </button>
            </>
          )}
          <button onClick={() => run(() => resolveNotice(notice.id, "dismiss"))} className="btn btn-gray btn-sm">
            Not now
          </button>
        </div>
      ) : notice.status === "answered" && notice.kind === "weekly" ? (
        <Link href="/home#reflection-heading" className="btn btn-plain btn-sm -ml-2 mt-1">
          See your week <ArrowRight size={14} weight="bold" aria-hidden />
        </Link>
      ) : notice.status === "answered" && notice.conversation_id ? (
        <Link href={`/chat/${notice.conversation_id}`} className="btn btn-plain btn-sm -ml-2 mt-1">
          Open the chat <ArrowRight size={14} weight="bold" aria-hidden />
        </Link>
      ) : (
        <p className="mt-2 text-footnote text-ink-faint">{notice.status === "answered" ? "Answered" : "Skipped"}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-subhead text-danger">
          {error}
        </p>
      )}
    </article>
  );
}
