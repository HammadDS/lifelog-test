"use client";

import { ArrowCounterClockwise, Microphone, Sparkle, User } from "@phosphor-icons/react";
import { MotionConfig, motion } from "motion/react";
import { useState } from "react";
import Bubble from "@/components/bubble";
import MoodIcon from "@/components/mood-icon";
import { hue } from "@/lib/hues";
import { EASE_OUT, SPRING, SPRING_BOUNCY, stagger } from "@/lib/motion";
import { MOODS } from "@/lib/moods";

// The landing page's live pieces: the real chat bubble, memory and map styles, playing with one person's real-feeling
// week. MotionConfig "user" drops the movement for people who ask for reduced motion and keeps the fades.

function Mark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center bg-accent font-bold leading-none text-accent-ink shadow-[inset_0_0.5px_0_rgb(255_255_255/0.35)] ${className}`}>
      l
    </span>
  );
}

const CHAT = [
  { role: "user", text: "Did 8K at F-9 Park before school. Longest run yet." },
  { role: "assistant", text: "Your longest yet, and before school! How did the left shin hold up?" },
  { role: "user", text: "Fine, actually. I kept it slow like Dr Farah said. The 10K on the 1st is starting to feel real.", voice: true },
] as const;

/** A short evening chat, one message at a time, then the entry Lifelog writes from it. Fills a <Phone> screen. */
export function HeroChat() {
  const step = (i: number) => ({
    initial: { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { ...SPRING, delay: 0.35 + i * 0.85 },
  });

  return (
    <MotionConfig reducedMotion="user">
      {/* The chat's nav bar, Messages style: the app's mark over its name. */}
      <div className="flex flex-col items-center gap-1 border-b border-line pb-2.5 pt-11">
        <Mark className="size-9 rounded-[10px] text-title-3" />
        <span className="text-caption font-medium">Lifelog</span>
      </div>
      <p className="mt-3 text-center text-caption text-ink-faint">Tuesday, 9:40 pm</p>
      <div className="mt-2 flex flex-col gap-2 px-3" aria-label="Example chat with Lifelog">
        {CHAT.map((m, i) => (
          <motion.div key={m.text} className="flex flex-col" {...step(i)}>
            <Bubble role={m.role}>{m.text}</Bubble>
            {"voice" in m && (
              <span className="mt-1.5 inline-flex items-center gap-1 self-end text-caption text-ink-faint">
                <Microphone size={12} weight="fill" aria-hidden /> Voice note, turned into text
              </span>
            )}
          </motion.div>
        ))}
      </div>

      {/* The entry arrives like a notification over the chat. */}
      <motion.article {...step(CHAT.length)} className="absolute inset-x-2.5 bottom-2.5 rounded-[34px] bg-raised p-4 shadow-float">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-caption font-medium text-ink-faint">
            <Sparkle size={14} weight="fill" className="text-accent" aria-hidden /> Tonight&apos;s entry
          </p>
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-medium ${MOODS[3].soft}`}>
            <MoodIcon value={4} size={14} weight="fill" aria-hidden /> Good
          </span>
        </div>
        <p className="mt-2 text-subhead leading-relaxed">
          Ran 8K at F-9 Park before school, my longest yet. I kept it slow like Dr Farah said, and the shin held up. The
          10K on 1 November is starting to feel real.
        </p>
      </motion.article>
    </MotionConfig>
  );
}

const FACTS = [
  { key: "goal", value: "Islamabad 10K on 1 November, the first one", quote: "Ten weeks of this and then the 10K, 1st November", when: "8 Oct" },
  { key: "longest run", value: "8K at F-9 Park", quote: "Did 8K at F-9 Park before school", when: "21 Oct" },
  { key: "physio", value: "Dr Farah, easy runs only for now", quote: "Dr Farah said easy runs only for now", when: "14 Oct" },
];

/** A message, the words Lifelog kept from it, and the memory card those words prove. Forget works. */
export function MemoryDemo() {
  const [forgotten, setForgotten] = useState<string[]>([]);
  const toggle = (key: string) => setForgotten((f) => (f.includes(key) ? f.filter((k) => k !== key) : [...f, key]));

  return (
    <MotionConfig reducedMotion="user">
      <div aria-label="Example of what Lifelog remembers">
        <div className="flex flex-col">
          <p className="mb-1.5 self-end text-caption text-ink-faint">You, on 8 Oct</p>
          <Bubble role="user">
            Did 5K before school. Legs felt like bricks.{" "}
            {/* A highlighter pen across the words Lifelog kept; the gradient runs on over line breaks. */}
            <motion.span
              className="rounded bg-no-repeat"
              style={{ backgroundImage: "linear-gradient(color-mix(in srgb, var(--accent-ink) 24%, transparent) 0 0)" }}
              initial={{ backgroundSize: "0% 100%" }}
              whileInView={{ backgroundSize: "100% 100%" }}
              viewport={{ once: true, amount: 1 }}
              transition={{ duration: 0.6, delay: 0.2, ease: EASE_OUT }}
            >
              Ten weeks of this and then the 10K, 1st November.
            </motion.span>
          </Bubble>
        </div>

        <div className="ml-6 flex items-center gap-3 py-2 text-caption font-medium text-ink-faint">
          <span className="h-10 w-px bg-line" aria-hidden /> Kept as a goal, with your words as proof
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className={`rounded-full px-3 py-1.5 text-subhead ${hue("running").chip}`}>running</span>
            <span className="text-footnote text-ink-faint">Recurring, came up on 9 days</span>
          </div>
          <dl className="mt-3 divide-y divide-line">
            {FACTS.map((f) => {
              const gone = forgotten.includes(f.key);
              return (
                <div key={f.key} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <dt className="text-caption text-ink-faint">{f.key}</dt>
                    <dd className={`mt-0.5 text-body ${gone ? "text-ink-faint line-through" : ""}`}>{f.value}</dd>
                    <dd className="mt-1 text-footnote text-ink-faint">
                      {gone ? (
                        "Forgotten. Lifelog won't use it again."
                      ) : (
                        <>
                          <q className="italic">{f.quote}</q> <span className="whitespace-nowrap">{f.when}</span>
                        </>
                      )}
                    </dd>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(f.key)}
                    className="btn btn-gray btn-sm shrink-0"
                  >
                    {gone ? (
                      <>
                        <ArrowCounterClockwise size={14} weight="bold" aria-hidden /> Undo
                      </>
                    ) : (
                      "Forget"
                    )}
                  </button>
                </div>
              );
            })}
          </dl>
        </div>
      </div>
    </MotionConfig>
  );
}

// Long names sit at the top and bottom of the ring, where there is room on a phone.
const NODES = [
  { name: "sister's wedding", strength: "Recurring, came up on 8 days", detail: "Mehndi on 12 December, barat on 14 December." },
  { name: "running", strength: "Recurring, came up on 9 days", detail: "Training for the Islamabad 10K on 1 November." },
  { name: "Ammi", person: "Your mother", detail: "Walking without her stick most days now." },
  { name: "baking", strength: "Recurring, came up on 5 days", detail: "A sourdough starter named Gulab. The second loaf worked." },
  { name: "book club", strength: "Mentioned, on 2 days", detail: "Six friends at Sana's. Just finished Tuesdays with Morrie." },
  { name: "teaching", strength: "Recurring, came up on 10 days", detail: "Grade 4, 34 students, and an inspection that went well." },
  { name: "Hamza", person: "A student in your class", detail: "Reading aloud again, even in front of the inspectors." },
  { name: "Mahnoor", person: "Your sister", detail: "Getting married in December. Planning the mehndi menu." },
];
// Pairs that came up on the same days, and on how many.
const LINKS = [
  [0, 7, 4],
  [0, 2, 2],
  [2, 3, 3],
  [5, 6, 5],
  [1, 5, 3],
  [2, 7, 2],
];

/** Home's map of what you've been into: you in the middle, the things and people around you. Tap one. */
export function LifeMap() {
  const [picked, setPicked] = useState(1);
  const at = NODES.map((_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / NODES.length;
    return { x: 50 + 34 * Math.cos(angle), y: 50 + 38 * Math.sin(angle) };
  });
  const current = NODES[picked];
  const often = LINKS.filter(([a, b]) => a === picked || b === picked).map(([a, b]) => NODES[a === picked ? b : a].name);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative mx-auto aspect-square w-full max-w-md">
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          {at.map((p, i) => (
            <line key={i} x1={50} y1={50} x2={p.x} y2={p.y} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {LINKS.map(([a, b, count]) => {
            const mx = (at[a].x + at[b].x) / 2;
            const my = (at[a].y + at[b].y) / 2;
            const lit = a === picked || b === picked;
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

        <div className="absolute left-1/2 top-1/2 grid size-18 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent text-subhead font-semibold text-accent-ink">
          You
        </div>

        {NODES.map((n, i) => (
          <div
            key={n.name}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-raised"
            style={{ left: `${at[i].x}%`, top: `${at[i].y}%` }}
          >
            <motion.button
              type="button"
              onClick={() => setPicked(i)}
              aria-pressed={i === picked}
              initial={{ scale: 0.6 }}
              whileInView={{ scale: 1 }}
              viewport={{ once: true }}
              transition={{ ...SPRING_BOUNCY, delay: stagger(i) }}
              className={`inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-subhead transition-[box-shadow,scale] active:scale-[0.97] ${
                n.person ? "bg-sunken text-ink" : hue(n.name).chip
              } ${i === picked ? "ring-2 ring-accent ring-offset-2 ring-offset-raised" : ""}`}
            >
              {n.person && <User size={14} weight="bold" aria-label="Person" />}
              {n.name}
            </motion.button>
          </div>
        ))}
      </div>

      <div aria-live="polite" className="mt-4 min-h-28">
        <p className={`text-subhead font-medium ${current.person ? "text-ink-soft" : hue(current.name).label}`}>
          {current.person ?? current.strength}
        </p>
        <p className="mt-0.5 text-title-2">{current.name}</p>
        <p className="mt-1 text-subhead text-ink-soft">
          {current.detail}
          {often.length > 0 && ` Often on the same day as ${new Intl.ListFormat("en-GB", { type: "conjunction" }).format(often)}.`}
        </p>
      </div>
    </MotionConfig>
  );
}
