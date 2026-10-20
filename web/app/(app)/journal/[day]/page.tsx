import { CaretLeft, CaretRight } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import OnThisDay from "@/components/on-this-day";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Day, type Me, type Memory } from "@/lib/backend";
import { addDays, longDay, todayIn } from "@/lib/format";
import DayView from "./day-view";

export const metadata: Metadata = { title: "Journal" };

export default function Page({ params }: PageProps<"/journal/[day]">) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 md:px-8 md:py-12">
      <Suspense fallback={<MemorySkeleton />}>
        <DayPage params={params} />
      </Suspense>
    </main>
  );
}

async function DayPage({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) notFound();
  await connection();
  const me = await read<Me>("/me");
  const timezone = me?.timezone ?? "UTC";
  const today = todayIn(timezone);
  if (day > today) notFound();

  const empty: Day = {
    day, mood: null, activities: [], text: null, text_by: null, written_from: 0, prompts: {}, messages: [], stale: false, photos: [],
    suggestions: ["work", "exercise", "friends", "family", "reading", "outdoors", "rest", "learning"],
  };
  const [entry, memories] = await Promise.all([read<Day>(`/days/${day}`), read<Memory[]>(`/days/${day}/memories`)]);
  const prev = addDays(day, -1);
  const next = addDays(day, 1);

  return (
    <>
      <header className="mb-8 flex items-start justify-between gap-4">
        <div>
          <Link href="/journal" className="text-sm font-medium text-ink-soft hover:text-ink">
            Journal
          </Link>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight md:text-4xl">
            {day === today ? "Today" : longDay(day)}
          </h1>
          {day === today && <p className="mt-1 text-ink-soft">{longDay(day)}</p>}
        </div>
        <nav aria-label="Other days" className="flex gap-1">
          <Link
            href={`/journal/${prev}`}
            aria-label="Previous day"
            className="grid size-10 place-items-center rounded-full ring-1 ring-line transition hover:bg-raised"
          >
            <CaretLeft size={18} />
          </Link>
          {next <= today && (
            <Link
              href={`/journal/${next}`}
              aria-label="Next day"
              className="grid size-10 place-items-center rounded-full ring-1 ring-line transition hover:bg-raised"
            >
              <CaretRight size={18} />
            </Link>
          )}
        </nav>
      </header>
      {/* key: a fresh view per day, so state from one day never leaks into the next */}
      <DayView key={day} entry={entry ?? empty} timezone={timezone} isToday={day === today} />
      <OnThisDay memories={memories ?? []} />
    </>
  );
}
