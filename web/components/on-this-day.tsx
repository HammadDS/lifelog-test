import Link from "next/link";
import type { Memory } from "@/lib/backend";
import { dayWithYear } from "@/lib/format";
import { mood } from "@/lib/moods";
import MoodIcon from "./mood-icon";

/** The same date a week, a month and years ago. Renders nothing when there's nothing to look back on. */
export default function OnThisDay({ memories }: { memories: Memory[] }) {
  if (memories.length === 0) return null;
  return (
    <section aria-labelledby={`on-this-day-${memories[0].day}`} className="mt-12">
      <h2 id={`on-this-day-${memories[0].day}`} className="font-display text-2xl font-semibold tracking-tight">
        On this day
      </h2>
      <ul className="-mx-5 mt-5 flex snap-x gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:px-0">
        {memories.map((m) => {
          const feeling = mood(m.mood);
          return (
            <li key={m.day} className="w-72 shrink-0 snap-start">
              <Link
                href={`/journal/${m.day}`}
                className="block h-full overflow-hidden rounded-[24px] bg-raised ring-1 ring-line transition hover:ring-accent/50"
              >
                {m.photo && (
                  // Private photo behind the visitor's cookie, so a plain img: next/image would cache it under a shared URL.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/photos/${m.photo}`} alt="" loading="lazy" className="h-40 w-full object-cover" />
                )}
                <div className="p-5">
                  <p className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-semibold text-accent">{m.label}</span>
                    <span className="text-ink-faint">{dayWithYear(m.day)}</span>
                  </p>
                  {feeling && (
                    <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${feeling.soft}`}>
                      <MoodIcon value={feeling.value} size={14} weight="fill" aria-hidden /> {feeling.label}
                    </span>
                  )}
                  {m.text && <p className="mt-3 line-clamp-4 text-[15px] leading-relaxed text-ink-soft">{m.text}</p>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
