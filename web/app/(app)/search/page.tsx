import { Camera, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import MoodIcon from "@/components/mood-icon";
import PageHeader from "@/components/page-header";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type SearchResult, type Tag } from "@/lib/backend";
import { dayWithYear } from "@/lib/format";
import { hue } from "@/lib/hues";
import { MOODS, mood as moodOf } from "@/lib/moods";

export const metadata: Metadata = { title: "Search" };

const SOURCE = { entry: "Entry", prompt: "Prompt", chat: "Chat" } as const;

export default function Page({ searchParams }: PageProps<"/search">) {
  return (
    <main className="mx-auto max-w-4xl px-5 py-8 md:px-8 md:py-12">
      <PageHeader title="Search" subtitle="Every entry, prompt answer and chat. Narrow it down by tag or mood." />
      <Suspense fallback={<MemorySkeleton />}>
        <SearchView searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SearchView({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
  const q = one(sp.q).slice(0, 100);
  const tag = one(sp.tag).toLowerCase().slice(0, 30);
  const moodValue = moodOf(Number(one(sp.mood)))?.value ?? null;

  const filters = new URLSearchParams();
  if (q) filters.set("q", q);
  if (tag) filters.set("tag", tag);
  if (moodValue) filters.set("mood", String(moodValue));
  const searching = q.length >= 2 || tag !== "" || moodValue !== null;
  const [tags, found] = await Promise.all([
    read<Tag[]>("/tags"),
    searching ? read<{ results: SearchResult[]; total: number }>(`/search?${filters}`) : null,
  ]);

  // A link that toggles one filter and keeps the others.
  const toggle = (key: "tag" | "mood", value: string) => {
    const next = new URLSearchParams(filters);
    if (next.get(key) === value) next.delete(key);
    else next.set(key, value);
    return `/search${next.size ? `?${next}` : ""}`;
  };

  return (
    <>
      <form action="/search" role="search" className="flex items-center gap-2 rounded-[28px] bg-raised p-2 ring-1 ring-line focus-within:ring-accent/60">
        <MagnifyingGlass size={20} className="ml-3 shrink-0 text-ink-faint" aria-hidden />
        <label htmlFor="q" className="sr-only">
          Search your journal
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={100}
          placeholder="A person, a place, a feeling"
          className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-[15px] outline-none placeholder:text-ink-faint focus-visible:outline-none"
        />
        {tag && <input type="hidden" name="tag" value={tag} />}
        {moodValue && <input type="hidden" name="mood" value={moodValue} />}
        <button className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]">
          Search
        </button>
      </form>

      <div className="mt-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2" aria-label="Filter by mood">
          {MOODS.map((m) => {
            const on = moodValue === m.value;
            return (
              <Link
                key={m.value}
                href={toggle("mood", String(m.value))}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                  on ? `${m.soft} ring-1 ring-current/30` : "bg-sunken text-ink-soft hover:text-ink"
                }`}
              >
                <MoodIcon value={m.value} size={16} weight={on ? "fill" : "regular"} aria-hidden /> {m.label}
              </Link>
            );
          })}
        </div>
        {tags && tags.length > 0 && (
          <div className="flex flex-wrap gap-2" aria-label="Filter by tag">
            {tags.map((t) => {
              const on = tag === t.tag;
              return (
                <Link
                  key={t.tag}
                  href={toggle("tag", t.tag)}
                  aria-pressed={on}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                    on ? `${hue(t.tag).chip} ring-1 ring-current/30` : "bg-sunken text-ink-soft hover:text-ink"
                  }`}
                >
                  {t.tag}
                  <span className="ml-1.5 opacity-60">{t.days}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-10">
        {!searching ? (
          <p className="max-w-[55ch] text-ink-soft">
            Type a word, or pick a tag or a mood. Try the name of a friend, or a place you keep going back to.
          </p>
        ) : found === null || found.results.length === 0 ? (
          <div className="max-w-lg rounded-[24px] bg-sunken p-6">
            <p className="font-display text-xl font-semibold">Nothing found</p>
            <p className="mt-1 text-ink-soft">
              {q.length === 1 ? "Search for at least two letters." : "No day matches that. Try another word, or remove a filter."}
            </p>
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-ink-faint">
              {found.total} {found.total === 1 ? "day" : "days"}
              {found.total > found.results.length ? `, showing the latest ${found.results.length}` : ""}
            </p>
            <ol className="space-y-3">
              {found.results.map((r) => {
                const feeling = moodOf(r.mood);
                return (
                  <li key={r.day}>
                    <Link
                      href={`/journal/${r.day}`}
                      className="block rounded-[24px] bg-raised p-5 ring-1 ring-line transition hover:ring-accent/50"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-lg font-semibold">{dayWithYear(r.day)}</span>
                        {feeling && (
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${feeling.soft}`}>
                            <MoodIcon value={feeling.value} size={14} weight="fill" aria-hidden /> {feeling.label}
                          </span>
                        )}
                        {r.photos > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs text-ink-faint">
                            <Camera size={14} aria-hidden /> {r.photos}
                          </span>
                        )}
                        {r.activities.map((a) => (
                          <span key={a} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${hue(a).chip}`}>
                            {a}
                          </span>
                        ))}
                      </div>
                      <ul className="mt-3 space-y-2">
                        {r.snippets.map((s, i) => (
                          <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
                            <span className="mt-0.5 w-14 shrink-0 text-xs font-medium uppercase text-ink-faint">{SOURCE[s.source]}</span>
                            <span className="text-ink-soft">
                              <Highlight text={s.text} q={q} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </>
  );
}

function Highlight({ text, q }: { text: string; q: string }) {
  if (q.length < 2) return <>{text}</>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark key={i} className="rounded bg-accent-soft px-0.5 text-accent-soft-ink">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
