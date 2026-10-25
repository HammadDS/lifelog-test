import { addDays, mondayOf, shortDay } from "@/lib/format";
import { MOODS, mood } from "@/lib/moods";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The last year as one square per day, colored by mood. Columns are weeks, Monday at the top. */
export default function MoodYear({ year, today }: { year: { day: string; mood: number }[]; today: string }) {
  const moods = new Map(year.map((d) => [d.day, d.mood]));
  const start = addDays(mondayOf(today), -52 * 7);
  const weeks = Array.from({ length: 53 }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));
  const logged = year.length;

  return (
    <div>
      {/* row-reverse starts the scroll at the right, so a phone opens on the latest weeks */}
      <div className="flex flex-row-reverse overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:none]">
        <div className="flex w-max gap-[3px]" role="img" aria-label={`Mood for the last year: ${logged} days logged`}>
          {weeks.map((week, w) => (
            <div key={week[0]} className="flex flex-col gap-[3px]">
              {/* A quiet month axis: the month's short name over the week it starts in. */}
              <span className="h-4 w-[11px] overflow-visible whitespace-nowrap text-caption-2 text-ink-faint" aria-hidden>
                {w > 0 && w < 52 && week[0].slice(5, 7) !== weeks[w - 1][0].slice(5, 7) ? MONTHS[Number(week[0].slice(5, 7)) - 1] : ""}
              </span>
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
      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-ink-faint">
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
