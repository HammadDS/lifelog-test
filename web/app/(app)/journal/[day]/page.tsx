import { CaretLeft, CaretRight } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import OnThisDay from "@/components/on-this-day";
import PageHeader from "@/components/page-header";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Day, type Me, type Memory } from "@/lib/backend";
import { addDays, longDay, todayIn } from "@/lib/format";
import DayView from "./day-view";

export const metadata: Metadata = { title: "Journal" };

export default function Page({ params }: PageProps<"/journal/[day]">) {
  return (
    <main>
      <Suspense
        fallback={
          <div className="page pt-24">
            <MemorySkeleton />
          </div>
        }
      >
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
      <PageHeader
        title={day === today ? "Today" : longDay(day)}
        subtitle={day === today ? longDay(day) : undefined}
        back={{ href: "/journal", label: "Journal" }}
        actions={
          <nav aria-label="Other days" className="flex gap-2">
            <Link href={`/journal/${prev}`} aria-label="Previous day" className="icon-btn">
              <CaretLeft size={18} weight="bold" />
            </Link>
            {next <= today && (
              <Link href={`/journal/${next}`} aria-label="Next day" className="icon-btn">
                <CaretRight size={18} weight="bold" />
              </Link>
            )}
          </nav>
        }
      />
      <div className="page space-y-8 pb-8">
        {/* key: a fresh view per day, so state from one day never leaks into the next */}
        <DayView key={day} entry={entry ?? empty} timezone={timezone} isToday={day === today} />
        <OnThisDay memories={memories ?? []} />
      </div>
    </>
  );
}
