"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { EASE_OUT } from "@/lib/motion";

const SEEN = "lifelog-unread"; // the count this device last showed

/** The tab's red count. It pops when it has grown since this device last showed it: a new question came in. */
export default function UnreadCount({ count }: { count: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion();
  useEffect(() => {
    try {
      // Plain animate, not useAnimate: React's dev double-run stops that one, and the rerun finds nothing new.
      if (count > Number(localStorage.getItem(SEEN) ?? 0) && ref.current && !still) {
        animate(ref.current, { scale: [1, 1.35, 0.92, 1] }, { duration: 0.45, ease: EASE_OUT });
      }
      localStorage.setItem(SEEN, String(count)); // 0 too, so the next question pops again
    } catch {} // ponytail: no storage (a private window), no pop
  }, [count, still]);

  if (!count) return null;
  return (
    <span
      ref={ref}
      className="absolute -right-2 -top-1.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-sys-red px-1 text-[12px] font-semibold leading-none text-white"
    >
      {count > 9 ? "9+" : count}
      <span className="sr-only"> new questions</span>
    </span>
  );
}
