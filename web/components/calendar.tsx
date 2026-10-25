import { CaretLeft, CaretRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import type { DaySummary } from "@/lib/backend";
import { addDays, longDay, monthEnd, monthTitle, shiftMonth, weekdayIndex } from "@/lib/format";
import { mood } from "@/lib/moods";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** Month grid, Monday first. Mood colors the day; a dot means you wrote or talked that day. */
export default function Calendar({ month, days, today }: { month: string; days: DaySummary[]; today: string }) {
  const byDay = new Map(days.map((d) => [d.day, d]));
  const first = `${month}-01`;
  const last = monthEnd(month);
  const cells: (string | null)[] = Array(weekdayIndex(first)).fill(null);
  for (let d = first; d <= last; d = addDays(d, 1)) cells.push(d);
  const thisMonth = today.slice(0, 7);

  return (
    <section aria-label={monthTitle(month)} className="card p-4 sm:p-5">
      <header className="mb-3 flex items-center justify-between pl-1">
        <h2 className="text-headline">{monthTitle(month)}</h2>
        <div className="flex gap-2">
          <Link href={`/journal?month=${shiftMonth(month, -1)}`} aria-label="Previous month" className="icon-btn">
            <CaretLeft size={18} weight="bold" />
          </Link>
          {month < thisMonth && (
            <Link href={`/journal?month=${shiftMonth(month, 1)}`} aria-label="Next month" className="icon-btn">
              <CaretRight size={18} weight="bold" />
            </Link>
          )}
        </div>
      </header>

      <div className="grid grid-cols-7 gap-x-1 gap-y-1.5 text-center" role="grid">
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="pb-1 text-caption font-semibold text-ink-faint" aria-hidden>
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`pad-${i}`} />;
          const info = byDay.get(d);
          const m = mood(info?.mood);
          const wrote = info && (info.has_entry || info.messages > 0 || info.photos > 0);
          const label = `${longDay(d)}${m ? `, ${m.label.toLowerCase()}` : ""}${wrote ? ", journaled" : ""}`;
          const base = "relative mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-full text-body tabular-nums";
          if (d > today) {
            return (
              <span key={d} className={`${base} text-ink-faint opacity-50`} aria-label={longDay(d)}>
                {Number(d.slice(8))}
              </span>
            );
          }
          // Today is the filled accent circle, as in Calendar; other days wear their mood's colour.
          const look = d === today ? "bg-accent font-semibold text-accent-ink" : m ? m.soft : "text-ink hover:bg-sunken";
          return (
            <Link key={d} href={`/journal/${d}`} aria-label={label} className={`${base} ${look} transition-opacity active:opacity-60`}>
              {Number(d.slice(8))}
              {wrote && <span className="absolute bottom-[14%] size-1 rounded-full bg-current opacity-70" aria-hidden />}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
