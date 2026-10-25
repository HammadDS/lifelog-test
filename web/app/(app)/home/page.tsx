import { ArrowDown, ArrowUp, BookOpenText, Fire, Smiley, Trophy } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import MoodIcon from "@/components/mood-icon";
import MoodYear from "@/components/mood-year";
import PageHeader from "@/components/page-header";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Insights, type Interest, type Me, type Reflection } from "@/lib/backend";
import { todayIn } from "@/lib/format";
import { hue } from "@/lib/hues";
import { mood } from "@/lib/moods";
import Lately from "./lately";
import Reflections from "./reflections";

export const metadata: Metadata = { title: "Home" };

export default function Page() {
  return (
    <main>
      <PageHeader title="Lately" subtitle="What you've been into, and what your journal shows about your weeks and moods." />
      <div className="page pb-8">
        <Suspense fallback={<MemorySkeleton />}>
          <HomeView />
        </Suspense>
      </div>
    </main>
  );
}

async function HomeView() {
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

  return (
    <div className="space-y-10">
      <section aria-labelledby="lately-heading">
        <h2 id="lately-heading" className="text-title-3">
          What you&apos;ve been into
        </h2>
        <p className="mt-1 mb-3 max-w-[60ch] text-subhead text-ink-soft">
          From your chats: the things and people you talk about. A line joins two that came up on the same days in the
          last 30. Tap one to see what Lifelog knows, in your own words.
        </p>
        <Lately
          name={me?.name ?? null}
          interests={interests ?? []}
          timezone={me?.timezone ?? "UTC"}
          now={new Date().toISOString()}
        />
      </section>

      {/* Health-style summary tiles: a small captioned header, then the number. */}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Day streak" value={data.streak.current} icon={<Fire size={16} weight="fill" className="text-sys-orange" aria-hidden />} />
        <Stat label="Best streak" value={data.streak.longest} icon={<Trophy size={16} weight="fill" className="text-sys-yellow" aria-hidden />} />
        <Stat
          label={data.days_journaled === 1 ? "Day journaled" : "Days journaled"}
          value={data.days_journaled}
          icon={<BookOpenText size={16} weight="fill" className="text-sys-blue" aria-hidden />}
        />
        <div className="card p-4">
          <dt className="flex items-center gap-1.5 text-footnote font-semibold text-ink-soft">
            <Smiley size={16} weight="fill" className="text-sys-green" aria-hidden /> Mood this week
          </dt>
          <dd className="mt-2 flex items-center gap-1.5">
            {this_week !== null ? (
              <>
                <span className="text-title-1 tabular-nums">{this_week.toFixed(1)}</span>
                <MoodIcon value={Math.round(this_week)} size={26} weight="fill" className="text-accent" aria-hidden />
              </>
            ) : (
              <span className="text-title-1 text-ink-faint">-</span>
            )}
          </dd>
          {this_week !== null && last_week !== null && this_week !== last_week && (
            <dd className="mt-0.5 inline-flex items-center gap-0.5 text-footnote text-ink-soft tabular-nums">
              {this_week > last_week ? (
                <ArrowUp size={12} weight="bold" className="text-sys-green" aria-hidden />
              ) : (
                <ArrowDown size={12} weight="bold" className="text-sys-red" aria-hidden />
              )}
              {Math.abs(this_week - last_week).toFixed(1)} vs last week
            </dd>
          )}
        </div>
      </dl>

      <Reflections reflections={reflections ?? []} today={today} hasJournal={data.days_journaled > 0} />

      <section aria-labelledby="patterns-heading">
        <h2 id="patterns-heading" className="text-title-3">
          What lifts your mood
        </h2>
        <p className="mt-1 mb-3 max-w-[60ch] text-subhead text-ink-soft">
          Your average mood on days with each activity, compared with days without it. From the last 90 days.
        </p>
        {data.patterns.length > 0 ? (
          <ul className="grouped">
            {data.patterns.map((p) => {
              const up = p.delta > 0;
              return (
                <li key={p.activity} className="px-4 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`rounded-full px-3 py-1 text-subhead font-medium ${hue(p.activity).chip}`}>{p.activity}</span>
                    <span className="inline-flex items-center gap-0.5 text-headline tabular-nums">
                      {up ? (
                        <ArrowUp size={14} weight="bold" className="text-sys-green" aria-hidden />
                      ) : (
                        <ArrowDown size={14} weight="bold" className="text-sys-red" aria-hidden />
                      )}
                      {Math.abs(p.delta).toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-2 text-footnote text-ink-soft tabular-nums">
                    <span className="font-semibold text-ink">{p.with.toFixed(1)}</span> on {p.days} days with it,{" "}
                    {p.without.toFixed(1)} without
                  </p>
                  {/* With it (tint) over without it (grey), on the 1 to 5 mood scale. */}
                  <div className="mt-2 space-y-1" aria-hidden>
                    <div className="h-1.5 rounded-full bg-accent" style={{ width: `${(p.with / 5) * 100}%` }} />
                    <div className="h-1.5 rounded-full bg-fill-strong" style={{ width: `${(p.without / 5) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="card max-w-[60ch] p-5 text-subhead text-ink-soft">
            Not enough to go on yet. Log a mood and what filled your day for a week or two, and patterns will show up here.
          </p>
        )}
      </section>

      <section aria-labelledby="year-heading">
        <h2 id="year-heading" className="text-title-3">
          Your year in moods
        </h2>
        <p className="mt-1 mb-3 text-subhead text-ink-soft">
          {data.year.length > 0
            ? `${data.year.length} days logged. Most often: ${mostCommon(data.year.map((d) => d.mood))}.`
            : "Every mood you log becomes one square."}
        </p>
        <div className="card p-4">
          <MoodYear year={data.year} today={today} />
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="card p-4">
      <dt className="flex items-center gap-1.5 text-footnote font-semibold text-ink-soft">
        {icon}
        {label}
      </dt>
      <dd className="mt-2 text-title-1 tabular-nums">{value}</dd>
    </div>
  );
}

function mostCommon(values: number[]) {
  const counts = new Map<number, number>();
  values.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return mood(top)!.label.toLowerCase();
}
