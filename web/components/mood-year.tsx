import { addDays, mondayOf, shortDay } from "@/lib/format";
import { MOODS, mood } from "@/lib/moods";

/** The last year as one square per day, colored by mood. Columns are weeks, Monday at the top. */
export default function MoodYear({ year, today }: { year: { day: string; mood: number }[]; today: string }) {
  const moods = new Map(year.map((d) => [d.day, d.mood]));
  const start = addDays(mondayOf(today), -52 * 7);
  const weeks = Array.from({ length: 53 }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));
  const logged = year.length;

  return (
    <div>
      <div className="overflow-x-auto pb-2">
        <div className="flex w-max gap-[3px]" role="img" aria-label={`Mood for the last year: ${logged} days logged`}>
          {weeks.map((week) => (
            <div key={week[0]} className="flex flex-col gap-[3px]">
              {week.map((d) => {
                const m = mood(moods.get(d));
                return (
                  <span
                    key={d}
                    title={d <= today ? `${shortDay(d)}${m ? `: ${m.label}` : ""}` : undefined}
                    className={`size-[11px] rounded-[3px] ${d > today ? "opacity-0" : m ? m.fill : "bg-sunken"}`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-faint">
        {MOODS.map((m) => (
          <li key={m.value} className="inline-flex items-center gap-1.5">
            <span className={`size-[11px] rounded-[3px] ${m.fill}`} aria-hidden /> {m.label}
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5">
          <span className="size-[11px] rounded-[3px] bg-sunken" aria-hidden /> Not logged
        </li>
      </ul>
    </div>
  );
}
