import Link from "next/link";
import type { Memory } from "@/lib/backend";
import { dayWithYear } from "@/lib/format";
import { mood } from "@/lib/moods";
import MoodIcon from "./mood-icon";

/** The same date a week, a month and years ago. Renders nothing when there's nothing to look back on. */
export default function OnThisDay({ memories }: { memories: Memory[] }) {
  if (memories.length === 0) return null;
  return (
    <section aria-labelledby={`on-this-day-${memories[0].day}`}>
      <h2 id={`on-this-day-${memories[0].day}`} className="mb-3 text-title-3">
        On this day
      </h2>
      {/* A swipeable row that bleeds to the screen edges and snaps card by card. */}
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] md:-mx-6 md:scroll-px-6 md:px-6">
        {memories.map((m) => {
          const feeling = mood(m.mood);
          return (
            <li key={m.day} className="w-[17rem] shrink-0 snap-start">
              <Link href={`/journal/${m.day}`} className="card pressable block h-full overflow-hidden">
                {m.photo && (
                  // Private photo behind the visitor's cookie, so a plain img: next/image would cache it under a shared URL.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/photos/${m.photo}`} alt="" loading="lazy" className="h-36 w-full object-cover" />
                )}
                <div className="p-4">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="text-headline">{m.label}</span>
                    <span className="text-footnote text-ink-faint tabular-nums">{dayWithYear(m.day)}</span>
                  </p>
                  {feeling && (
                    <span className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-semibold ${feeling.soft}`}>
                      <MoodIcon value={feeling.value} size={14} weight="fill" aria-hidden /> {feeling.label}
                    </span>
                  )}
                  {m.text && <p className="mt-2 line-clamp-4 text-subhead leading-relaxed text-ink-soft">{m.text}</p>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
