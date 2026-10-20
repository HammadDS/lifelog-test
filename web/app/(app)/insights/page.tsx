import { ArrowDown, ArrowUp, Fire } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import MoodIcon from "@/components/mood-icon";
import MoodYear from "@/components/mood-year";
import PageHeader from "@/components/page-header";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Insights, type Interest, type Me, type Reflection } from "@/lib/backend";
import { mondayOf, todayIn } from "@/lib/format";
import { hue } from "@/lib/hues";
import { mood } from "@/lib/moods";
import Reflections from "./reflections";

export const metadata: Metadata = { title: "Insights" };

export default function Page() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 md:px-8 md:py-12">
      <PageHeader title="Insights" subtitle="What your journal shows about your weeks, your moods and what lifts them." />
      <Suspense fallback={<MemorySkeleton />}>
        <InsightsView />
      </Suspense>
    </main>
  );
}

async function InsightsView() {
  await connection();
  const [insights, reflections, me, interests] = await Promise.all([
    read<Insights>("/insights"),
    read<Reflection[]>("/reflections"),
    read<Me>("/me"),
    read<Interest[]>("/profile"),
  ]);
  const today = insights?.today ?? todayIn(me?.timezone ?? "UTC");
  const data: Insights = insights ?? {
    today,
    streak: { current: 0, longest: 0 },
    days_journaled: 0,
    mood_week: { this_week: null, last_week: null },
    patterns: [],
    year: [],
  };
  const { this_week, last_week } = data.mood_week;
  const onMind = (interests ?? []).filter((i) => i.status !== "dropped").slice(0, 10);

  return (
    <div className="flex flex-col gap-14">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
        <Stat label="day streak" value={data.streak.current} icon={<Fire size={22} weight="fill" className="text-accent" aria-hidden />} />
        <Stat label="best streak" value={data.streak.longest} />
        <Stat label={data.days_journaled === 1 ? "day journaled" : "days journaled"} value={data.days_journaled} />
        <div>
          <dt className="sr-only">Mood this week</dt>
          <dd className="flex items-center gap-2">
            {this_week !== null ? (
              <>
                <MoodIcon value={Math.round(this_week)} size={36} weight="fill" className="text-accent" aria-hidden />
                <span className="font-display text-4xl font-semibold tracking-tight">{this_week.toFixed(1)}</span>
              </>
            ) : (
              <span className="font-display text-4xl font-semibold tracking-tight text-ink-faint">-</span>
            )}
          </dd>
          <dd className="mt-1 text-sm text-ink-soft">
            mood this week
            {this_week !== null && last_week !== null && this_week !== last_week && (
              <span className={`ml-1 inline-flex items-center gap-0.5 font-medium ${this_week > last_week ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
                {this_week > last_week ? <ArrowUp size={12} weight="bold" aria-hidden /> : <ArrowDown size={12} weight="bold" aria-hidden />}
                {Math.abs(this_week - last_week).toFixed(1)} vs last week
              </span>
            )}
          </dd>
        </div>
      </dl>

      <Reflections reflections={reflections ?? []} week={mondayOf(today)} hasJournal={data.days_journaled > 0} />

      <section aria-labelledby="patterns-heading">
        <h2 id="patterns-heading" className="font-display text-2xl font-semibold tracking-tight">
          What lifts your mood
        </h2>
        <p className="mt-1 max-w-[60ch] text-ink-soft">
          Your average mood on days with each activity, compared with days without it. From the last 90 days.
        </p>
        {data.patterns.length > 0 ? (
          <ul className="mt-6 grid gap-3 md:grid-cols-2">
            {data.patterns.map((p) => {
              const up = p.delta > 0;
              return (
                <li key={p.activity} className="flex items-center gap-4 rounded-[24px] bg-raised p-4 ring-1 ring-line">
                  <span className={`rounded-full px-3 py-1 text-sm font-medium ${hue(p.activity).chip}`}>{p.activity}</span>
                  <p className="flex-1 text-sm text-ink-soft">
                    <span className="font-semibold text-ink">{p.with.toFixed(1)}</span> on {p.days} days with it,{" "}
                    {p.without.toFixed(1)} without
                  </p>
                  <span
                    className={`inline-flex items-center gap-0.5 font-display text-lg font-semibold ${up ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}
                  >
                    {up ? <ArrowUp size={14} weight="bold" aria-hidden /> : <ArrowDown size={14} weight="bold" aria-hidden />}
                    {Math.abs(p.delta).toFixed(1)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-6 max-w-[60ch] rounded-[24px] bg-sunken p-6 text-ink-soft">
            Not enough to go on yet. Log a mood and what filled your day for a week or two, and patterns will show up here.
          </p>
        )}
      </section>

      <section aria-labelledby="year-heading">
        <h2 id="year-heading" className="font-display text-2xl font-semibold tracking-tight">
          Your year in moods
        </h2>
        <p className="mt-1 mb-6 text-ink-soft">
          {data.year.length > 0
            ? `${data.year.length} days logged. Most often: ${mostCommon(data.year.map((d) => d.mood))}.`
            : "Every mood you log becomes one square."}
        </p>
        <MoodYear year={data.year} today={today} />
      </section>

      <section aria-labelledby="mind-heading">
        <h2 id="mind-heading" className="font-display text-2xl font-semibold tracking-tight">
          On your mind lately
        </h2>
        {onMind.length > 0 ? (
          <>
            <ul className="mt-5 flex flex-wrap gap-2">
              {onMind.map((i) => (
                <li key={i.id} className={`rounded-full px-4 py-2 text-sm font-medium ${hue(i.name).chip}`}>
                  {i.name}
                  <span className="ml-1.5 opacity-70">{i.facts.length}</span>
                </li>
              ))}
            </ul>
            <Link href="/memory" className="mt-4 inline-block text-sm font-semibold text-accent underline-offset-4 hover:underline">
              See what Lifelog remembers
            </Link>
          </>
        ) : (
          <p className="mt-2 text-ink-soft">The things you talk about most will show up here.</p>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd className="flex items-center gap-2">
        {icon}
        <span className="font-display text-4xl font-semibold tracking-tight">{value}</span>
      </dd>
      <dd className="mt-1 text-sm text-ink-soft">{label}</dd>
    </div>
  );
}

function mostCommon(values: number[]) {
  const counts = new Map<number, number>();
  values.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return mood(top)!.label.toLowerCase();
}
