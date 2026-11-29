"use client";

import { Fire } from "@phosphor-icons/react";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { EASE_OUT } from "@/lib/motion";

const MILESTONES = [7, 30, 100, 365];
const SEEN = "lifelog-streak-milestone"; // the milestone this device last celebrated

/** The Today card's streak. Reaching 7, 30, 100 or 365 days in a row celebrates once: the flame jumps, the line lights up. */
export default function Streak({ current, longest }: { current: number; longest: number }) {
  const line = useRef<HTMLParagraphElement>(null);
  const flame = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion();
  useEffect(() => {
    try {
      let seen = Number(localStorage.getItem(SEEN) ?? 0);
      if (current < seen) seen = 0; // the streak broke since, so its milestones count again
      const reached = MILESTONES.findLast((m) => m <= current) ?? 0;
      if (reached > seen) {
        line.current?.setAttribute("data-party", ""); // lights the line up (the data-party classes)
        // Plain animate, not useAnimate: React's dev double-run stops that one, and the rerun finds nothing new.
        if (flame.current && !still) {
          animate(flame.current, { scale: [1, 1.8, 0.9, 1.15, 1], rotate: [0, -15, 12, -5, 0] }, { duration: 0.8, ease: EASE_OUT });
        }
      }
      localStorage.setItem(SEEN, String(Math.max(seen, reached)));
    } catch {} // ponytail: no storage (a private window), no party
  }, [current, still]);

  if (current < 1) return null;
  return (
    // Padding always, so lighting up moves nothing; the negative margins keep the text where it was.
    <p
      ref={line}
      className="group -my-1 -mr-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-footnote text-ink-soft tabular-nums transition-colors duration-500 data-party:bg-sys-orange/15 data-party:text-ink"
    >
      <span ref={flame} data-flame className="inline-flex">
        <Fire size={16} weight="fill" className="text-sys-orange" aria-hidden />
      </span>
      {current}-day streak
      {longest > current && <span className="text-ink-faint">, best {longest}</span>}
      <span className="sr-only hidden group-data-party:inline">, a new milestone</span>
    </p>
  );
}
