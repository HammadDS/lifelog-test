import { Fire, Lightbulb, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import Calendar from "@/components/calendar";
import MoodPicker from "@/components/mood-picker";
import OnThisDay from "@/components/on-this-day";
import PageHeader from "@/components/page-header";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Day, type DaySummary, type Insights, type Me, type Memory } from "@/lib/backend";
import { longDay, monthEnd, todayIn } from "@/lib/format";
import { promptFor } from "@/lib/prompts";

export const metadata: Metadata = { title: "Journal" };

export default function Page({ searchParams }: PageProps<"/journal">) {
  return (
    <main>
      <PageHeader
        title="Journal"
        subtitle="One page a day. Talk, tap a mood, or answer a prompt."
        actions={
          <Link href="/search" aria-label="Search your journal" className="icon-btn">
            <MagnifyingGlass size={20} weight="bold" />
          </Link>
        }
      />
      <div className="page pb-8">
        <Suspense fallback={<MemorySkeleton />}>
          <Journal searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Journal({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { month: asked } = await searchParams;
  await connection(); // "today" depends on the request time
  const [me, insights] = await Promise.all([read<Me>("/me"), read<Insights>("/insights")]);
  const today = insights?.today ?? todayIn(me?.timezone ?? "UTC");
  const month = typeof asked === "string" && /^\d{4}-\d{2}$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [days, todayEntry, memories] = await Promise.all([
    read<DaySummary[]>(`/days?start=${month}-01&end=${monthEnd(month)}`),
    read<Day>(`/days/${today}`),
    read<Memory[]>(`/days/${today}/memories`),
  ]);
  const prompt = promptFor(today);
  const streak = insights?.streak ?? { current: 0, longest: 0 };

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <section className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-footnote font-semibold uppercase tracking-[0.02em] text-ink-faint">{longDay(today)}</p>
            {streak.current > 0 && (
              <p className="inline-flex items-center gap-1 text-footnote text-ink-soft tabular-nums">
                <Fire size={16} weight="fill" className="text-sys-orange" aria-hidden />
                {streak.current}-day streak
                {streak.longest > streak.current && <span className="text-ink-faint">, best {streak.longest}</span>}
              </p>
            )}
          </div>
          <h2 className="mt-1 text-title-2">How&apos;s today going?</h2>
          <div className="mt-5">
            <MoodPicker day={today} value={todayEntry?.mood ?? null} />
          </div>
          <Link href={`/journal/${today}`} className="btn btn-filled btn-lg mt-5">
            Open today&apos;s page
          </Link>
        </section>

        <section className="card p-5">
          <p className="flex items-center gap-1.5 text-footnote font-semibold uppercase tracking-[0.02em] text-ink-faint">
            <Lightbulb size={16} weight="fill" className="text-sys-yellow" aria-hidden /> Today&apos;s prompt
          </p>
          <p className="mt-2 text-title-3">{prompt}</p>
          <Link href={`/chat/new?prompt=${encodeURIComponent(prompt)}`} className="btn btn-tinted btn-sm mt-4">
            Talk it through with Lifelog
          </Link>
        </section>
      </div>

      <Calendar month={month} days={days ?? []} today={today} />

      <OnThisDay memories={memories ?? []} />
    </div>
  );
}
