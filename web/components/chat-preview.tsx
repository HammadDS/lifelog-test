"use client";

import { ChatCircleText, Sparkle } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { SPRING } from "@/lib/motion";
import Bubble from "./bubble";

// The sign-in pages' product shot: the real chat components playing one short exchange on a phone screen (see
// components/landing/phone.tsx), so a visitor sees what Lifelog does (listen, write the entry, follow up).
const SCRIPT = [
  { role: "user", text: "Lost 3-1 tonight. My backhand is still a mess." },
  { role: "assistant", text: "3-1 still means you took a game off them. Who were you playing?" },
  { role: "user", text: "Bilal, from the club across town. Rematch on Saturday." },
] as const;
const STEPS = SCRIPT.length + 2; // the bubbles, then the entry Lifelog writes, then the follow-up

const enter = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: SPRING } as const;

export default function ChatPreview() {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const timers = Array.from({ length: STEPS }, (_, i) => setTimeout(() => setStep(i + 1), 700 + i * 1300));
    return () => timers.forEach(clearTimeout);
  }, [reduce]);

  const shown = reduce ? STEPS : step;

  return (
    <div className="flex h-full flex-col gap-2 px-3 pb-4 pt-14" aria-label="Example conversation with Lifelog">
      <AnimatePresence>
        {SCRIPT.slice(0, shown).map((m) => (
          <motion.div key={m.text} className="flex flex-col" {...enter}>
            <Bubble role={m.role}>{m.text}</Bubble>
          </motion.div>
        ))}

        {shown > SCRIPT.length && (
          <motion.div key="entry" className="mt-3 rounded-[24px] bg-raised p-4" {...enter}>
            <p className="flex items-center gap-1.5 text-caption font-medium text-ink-faint">
              <Sparkle size={14} weight="fill" className="text-accent" aria-hidden /> Tonight&apos;s entry, written by Lifelog
            </p>
            <p className="mt-2 text-subhead leading-relaxed">
              Lost 3-1 tonight, and my backhand let me down again. Still took a game off him. Rematch with Bilal on
              Saturday.
            </p>
          </motion.div>
        )}

        {shown > SCRIPT.length + 1 && (
          <motion.div key="followup" className="mt-auto rounded-[24px] bg-accent-soft p-4 text-accent-soft-ink" {...enter}>
            <p className="flex items-center gap-2 text-caption font-medium">
              <ChatCircleText size={16} weight="fill" aria-hidden /> Sunday morning
            </p>
            <p className="mt-1 text-headline">How did the rematch with Bilal go?</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
