"use client";

import { useState, useTransition } from "react";
import { saveDay } from "@/app/actions";
import { MOODS } from "@/lib/moods";
import MoodIcon from "./mood-icon";

/** Five moods, one tap. Tapping the chosen mood again clears it. Saves right away. */
export default function MoodPicker({ day, value }: { day: string; value: number | null }) {
  const [current, setCurrent] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const pick = (v: number) => {
    const before = current;
    const next = current === v ? null : v;
    setCurrent(next);
    start(async () => {
      const result = await saveDay(day, { mood: next });
      if (!result.ok) {
        setCurrent(before);
        setError(result.error);
      } else setError(null);
    });
  };

  return (
    <div>
      <div role="radiogroup" aria-label="Mood" className="grid grid-cols-5 gap-1 sm:gap-2">
        {MOODS.map((m) => {
          const selected = current === m.value;
          return (
            <button
              key={m.value}
              role="radio"
              aria-checked={selected}
              onClick={() => pick(m.value)}
              className="group flex flex-col items-center gap-1.5 rounded-[24px] py-2 transition active:scale-95"
            >
              <span
                className={`grid size-12 place-items-center rounded-full transition sm:size-14 ${
                  selected ? `${m.soft} scale-110 shadow-sm` : "bg-sunken text-ink-faint group-hover:text-ink"
                }`}
              >
                <MoodIcon value={m.value} size={28} weight={selected ? "fill" : "regular"} aria-hidden />
              </span>
              <span className={`text-xs font-medium ${selected ? "text-ink" : "text-ink-faint"}`}>{m.label}</span>
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
