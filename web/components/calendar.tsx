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
    <section aria-label={monthTitle(month)} className="rounded-[24px] bg-raised p-5 ring-1 ring-line sm:p-6">
      <header className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold">{monthTitle(month)}</h2>
        <div className="flex gap-1">
          <Link
            href={`/journal?month=${shiftMonth(month, -1)}`}
            aria-label="Previous month"
            className="grid size-9 place-items-center rounded-full text-ink-soft transition hover:bg-sunken hover:text-ink"
          >
            <CaretLeft size={18} />
          </Link>
          {month < thisMonth && (
            <Link
              href={`/journal?month=${shiftMonth(month, 1)}`}
              aria-label="Next month"
              className="grid size-9 place-items-center rounded-full text-ink-soft transition hover:bg-sunken hover:text-ink"
            >
              <CaretRight size={18} />
            </Link>
          )}
        </div>
      </header>

      <div className="grid grid-cols-7 gap-1.5 text-center" role="grid">
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="pb-1 text-xs font-medium text-ink-faint" aria-hidden>
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`pad-${i}`} />;
          const info = byDay.get(d);
          const m = mood(info?.mood);
          const wrote = info && (info.has_entry || info.messages > 0 || info.photos > 0);
          const label = `${longDay(d)}${m ? `, ${m.label.toLowerCase()}` : ""}${wrote ? ", journaled" : ""}`;
          const base = `relative grid aspect-square place-items-center rounded-full text-sm font-medium transition ${
            d === today ? "ring-2 ring-accent ring-offset-2 ring-offset-raised" : ""
          }`;
          if (d > today) {
            return (
              <span key={d} className={`${base} text-ink-faint/50`} aria-label={longDay(d)}>
                {Number(d.slice(8))}
              </span>
            );
          }
          return (
            <Link
              key={d}
              href={`/journal/${d}`}
              aria-label={label}
              className={`${base} ${m ? m.soft : "text-ink hover:bg-sunken"} hover:scale-105`}
            >
              {Number(d.slice(8))}
              {wrote && <span className="absolute bottom-1 size-1 rounded-full bg-current opacity-70" aria-hidden />}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
