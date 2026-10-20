import { ArrowRight, Fire, Lightbulb, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import Calendar from "@/components/calendar";
import MoodPicker from "@/components/mood-picker";
import OnThisDay from "@/components/on-this-day";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Day, type DaySummary, type Insights, type Me, type Memory } from "@/lib/backend";
import { longDay, monthEnd, todayIn } from "@/lib/format";
import { promptFor } from "@/lib/prompts";

export const metadata: Metadata = { title: "Journal" };

export default function Page({ searchParams }: PageProps<"/journal">) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <Suspense fallback={<MemorySkeleton />}>
        <Journal searchParams={searchParams} />
      </Suspense>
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
    <>
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 md:mb-10">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">Journal</h1>
          <p className="mt-2 text-ink-soft">One page a day. Talk, tap a mood, or answer a prompt.</p>
        </div>
        <div className="flex items-center gap-2">
          {streak.current > 0 && (
            <p className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-4 py-2 font-medium text-accent-soft-ink">
              <Fire size={20} weight="fill" aria-hidden />
              {streak.current}-day streak
              {streak.longest > streak.current && <span className="font-normal opacity-80">, best {streak.longest}</span>}
            </p>
          )}
          <Link
            href="/search"
            aria-label="Search your journal"
            className="grid size-10 place-items-center rounded-full ring-1 ring-line transition hover:bg-raised"
          >
            <MagnifyingGlass size={18} />
          </Link>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.15fr]">
        <div className="flex flex-col gap-6">
          <section className="rounded-[24px] bg-raised p-6 ring-1 ring-line">
            <p className="text-sm text-ink-faint">{longDay(today)}</p>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight">How&apos;s today going?</h2>
            <div className="mt-5">
              <MoodPicker day={today} value={todayEntry?.mood ?? null} />
            </div>
            <Link
              href={`/journal/${today}`}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
            >
              Open today&apos;s page <ArrowRight size={16} weight="bold" aria-hidden />
            </Link>
          </section>

          <section className="rounded-[24px] bg-accent-soft p-6 text-accent-soft-ink">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Lightbulb size={18} weight="fill" aria-hidden /> Today&apos;s prompt
            </p>
            <p className="mt-2 font-display text-2xl font-medium leading-snug">{prompt}</p>
            <Link
              href={`/chat/new?prompt=${encodeURIComponent(prompt)}`}
              className="mt-4 inline-flex items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
            >
              Talk it through with Lifelog <ArrowRight size={16} weight="bold" aria-hidden />
            </Link>
          </section>
        </div>

        <Calendar month={month} days={days ?? []} today={today} />
      </div>

      <OnThisDay memories={memories ?? []} />
    </>
  );
}
