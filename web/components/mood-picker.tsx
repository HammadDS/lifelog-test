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
      <div role="radiogroup" aria-label="Mood" className="grid grid-cols-5 gap-2">
        {MOODS.map((m) => {
          const selected = current === m.value;
          return (
            <button
              key={m.value}
              role="radio"
              aria-checked={selected}
              onClick={() => pick(m.value)}
              className="group flex flex-col items-center gap-1.5"
            >
              <span
                className={`grid size-12 place-items-center rounded-full transition-[background-color,color,scale] group-active:scale-90 sm:size-14 ${
                  selected ? m.soft : "bg-sunken text-ink-faint"
                }`}
              >
                <MoodIcon value={m.value} size={28} weight={selected ? "fill" : "regular"} aria-hidden />
              </span>
              <span className={`text-caption ${selected ? "font-semibold text-ink" : "text-ink-faint"}`}>{m.label}</span>
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-footnote text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
