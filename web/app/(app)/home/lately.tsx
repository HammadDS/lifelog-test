"use client";

import { User } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { CategoryTag, FactMeta, strengthLabel } from "@/components/fact-meta";
import type { Interest } from "@/lib/backend";
import { addDays, relative, shortDate, todayIn } from "@/lib/format";
import { hue } from "@/lib/hues";
import { SPRING, stagger } from "@/lib/motion";

const MAX_NODES = 9; // more than this crowds a phone screen
const MAX_LIST = 7; // more details than this read as a long column: show them as tickets

/**
 * What you've been into: you in the middle, the things and people you talk about around you (most recent first), and
 * a line between two of them for the days they came up in the same day's chats. Tap one to see what Lifelog knows.
 */
export default function Lately({
  name,
  interests,
  timezone,
  now,
}: {
  name: string | null;
  interests: Interest[];
  timezone: string;
  now: string;
}) {
  const nodes = interests.filter((i) => i.status !== "dropped").slice(0, MAX_NODES);
  const [picked, setPicked] = useState<number>();

  if (nodes.length === 0) {
    return (
      <p className="card max-w-[60ch] p-5 text-subhead text-ink-soft">
        Talk to Lifelog for a few days and a map of what you&apos;re into will grow here.
      </p>
    );
  }

  // Days each one came up in the last 30, and the days two came up together.
  const since = addDays(todayIn(timezone, new Date(now)), -30);
  const recent = nodes.map((n) => new Set(n.days.filter((d) => d > since)));
  const links: { a: number; b: number; count: number }[] = [];
  nodes.forEach((_, a) =>
    nodes.slice(a + 1).forEach((_, j) => {
      const b = a + 1 + j;
      const count = [...recent[a]].filter((d) => recent[b].has(d)).length;
      if (count >= 2) links.push({ a, b, count }); // one shared day is chance; two or more is a pattern
    }),
  );

  const at = nodes.map((_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / nodes.length;
    return { x: 50 + 34 * Math.cos(angle), y: 50 + 38 * Math.sin(angle) };
  });

  const busiest = nodes.reduce((best, n, i) => (recent[i].size > recent[nodes.indexOf(best)].size ? n : best));
  const current = nodes.find((n) => n.id === picked) ?? busiest;
  const currentAt = nodes.indexOf(current);
  const person = current.kind === "person";
  const relation = person ? current.facts.find((f) => f.key === "relation") : undefined;
  const details = current.facts.filter((f) => f !== relation);
  const often = links
    .filter((l) => l.a === currentAt || l.b === currentAt)
    .map((l) => ({ name: nodes[l.a === currentAt ? l.b : l.a].name, count: l.count }))
    .sort((x, y) => y.count - x.count)
    .slice(0, 3);

  return (
    <div className="space-y-3 md:grid md:grid-cols-2 md:items-start md:gap-3 md:space-y-0">
      <div className="card px-4 py-2">
        <div className="relative mx-auto aspect-square w-full max-w-md">
          <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
            {at.map((p, i) => (
              <line key={i} x1={50} y1={50} x2={p.x} y2={p.y} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {links.map(({ a, b, count }) => {
              // Bow each line toward the middle so it doesn't run along the edge of the ring.
              const mx = (at[a].x + at[b].x) / 2;
              const my = (at[a].y + at[b].y) / 2;
              const lit = a === currentAt || b === currentAt;
              return (
                <path
                  key={`${a}-${b}`}
                  d={`M ${at[a].x} ${at[a].y} Q ${mx + (50 - mx) * 0.45} ${my + (50 - my) * 0.45} ${at[b].x} ${at[b].y}`}
                  fill="none"
                  className={`transition-[stroke,opacity] ${lit ? "stroke-accent opacity-80" : "stroke-ink-faint opacity-25"}`}
                  strokeWidth={Math.min(1 + count, 5)}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>

          <div className="absolute left-1/2 top-1/2 grid size-20 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent p-2 text-center text-subhead font-semibold text-accent-ink">
            <span className="line-clamp-2 break-words">{name || "You"}</span>
          </div>

          {nodes.map((n, i) => {
            const big = recent[i].size >= 4;
            const on = n.id === current.id;
            const style = n.kind === "person" ? "bg-sunken text-ink" : hue(n.name).chip;
            return (
              // The solid backing keeps the lines from showing through the see-through chip colours.
              <div
                key={n.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-raised"
                style={{ left: `${at[i].x}%`, top: `${at[i].y}%` }}
              >
                <motion.button
                  type="button"
                  onClick={() => setPicked(n.id)}
                  aria-pressed={on}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ ...SPRING, delay: stagger(i) }}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full font-medium transition-[box-shadow,scale] active:scale-[0.96] ${style} ${
                    big ? "px-3.5 py-1.5 text-subhead" : "px-3 py-1 text-footnote"
                  } ${on ? "ring-2 ring-accent ring-offset-2 ring-offset-raised" : ""}`}
                >
                  {n.kind === "person" && <User size={14} weight="bold" aria-label="Person" />}
                  {n.name}
                </motion.button>
              </div>
            );
          })}
        </div>
      </div>

      <div aria-live="polite" className="card p-5">
        <p className={`text-footnote font-semibold ${person ? "text-ink-soft" : hue(current.name).label}`}>
          {person ? (relation ? `Your ${relation.value}` : "Someone in your life") : strengthLabel(current, timezone)}
        </p>
        <h3 className="mt-0.5 text-title-2">{current.name}</h3>
        <p className="mt-1 text-subhead text-ink-soft">
          {person && `${strengthLabel(current, timezone)}. `}
          First came up {shortDate(current.first_seen, timezone)}, last {relative(current.last_mentioned, timezone, new Date(now))}.
          {often.length > 0 && ` Often on the same day as ${often.map((o) => o.name).join(", ")}.`}
        </p>
        {details.length > MAX_LIST ? (
          <Tickets facts={details} history={current.history} timezone={timezone} />
        ) : (
          details.length > 0 && (
            <dl className="mt-4 divide-y divide-line border-t border-line">
              {details.map((f) => (
                <div key={f.id} className="grid grid-cols-[6.5rem_1fr] gap-3 py-2.5 text-subhead">
                  <dt className="text-ink-faint">{f.key}</dt>
                  <dd>
                    {f.value}
                    <CategoryTag category={f.category} />
                    <FactMeta fact={f} history={current.history} timezone={timezone} />
                  </dd>
                </div>
              ))}
            </dl>
          )
        )}
        <Link href="/memory" className="btn btn-plain btn-sm mt-2 -ml-2">
          See everything Lifelog remembers
        </Link>
      </div>
    </div>
  );
}

/** Many details as a grid of short tickets. Tap one to read it in full, with the words it came from. */
function Tickets({ facts, history, timezone }: { facts: Interest["facts"]; history: Interest["history"]; timezone: string }) {
  const [open, setOpen] = useState<number>();
  return (
    <ul className="mt-4 grid grid-cols-2 gap-2">
      {facts.map((f) => {
        const shown = f.id === open;
        return (
          <li key={f.id} className={`rounded-[14px] bg-sunken p-3 ${shown ? "col-span-2 ring-2 ring-accent" : ""}`}>
            <button type="button" onClick={() => setOpen(shown ? undefined : f.id)} aria-expanded={shown} className="w-full text-left transition-opacity active:opacity-60">
              <span className="block truncate text-caption text-ink-faint">{f.key}</span>
              <span className={`mt-0.5 text-subhead ${shown ? "block" : "line-clamp-2"}`}>
                {f.value}
                <CategoryTag category={f.category} />
              </span>
            </button>
            {shown && <FactMeta fact={f} history={history} timezone={timezone} />}
          </li>
        );
      })}
    </ul>
  );
}
