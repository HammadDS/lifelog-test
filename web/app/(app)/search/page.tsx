import { Camera, CaretRight, MagnifyingGlass } from "@phosphor-icons/react/ssr";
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
    <main>
      <PageHeader title="Search" subtitle="Every entry, prompt answer and chat. Narrow it down by tag or mood." />
      <div className="page pb-8">
        <Suspense fallback={<MemorySkeleton />}>
          <SearchView searchParams={searchParams} />
        </Suspense>
      </div>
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
      {/* The iOS search field: a grey capsule under the large title. Enter (or Search) submits the GET form. */}
      <form action="/search" role="search" className="flex items-center gap-1">
        <label className="search-field flex-1 focus-within:ring-2 focus-within:ring-accent/40">
          <MagnifyingGlass size={17} className="shrink-0" aria-hidden />
          <span className="sr-only">Search your journal</span>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={100}
            placeholder="A person, a place, a feeling"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent py-1.5 text-body text-ink outline-none placeholder:text-ink-faint focus-visible:outline-none"
          />
        </label>
        {tag && <input type="hidden" name="tag" value={tag} />}
        {moodValue && <input type="hidden" name="mood" value={moodValue} />}
        <button className="btn btn-plain">Search</button>
      </form>

      {/* Filter chips: one scrolling line each on a phone, wrapped on wider screens. */}
      <div className="mt-4 space-y-2">
        <div role="group" className={chipRow} aria-label="Filter by mood">
          {MOODS.map((m) => {
            const on = moodValue === m.value;
            return (
              <Link key={m.value} href={toggle("mood", String(m.value))} aria-pressed={on} className={`${chip} ${on ? chipOn : chipOff}`}>
                <MoodIcon value={m.value} size={16} weight={on ? "fill" : "regular"} aria-hidden /> {m.label}
              </Link>
            );
          })}
        </div>
        {tags && tags.length > 0 && (
          <div role="group" className={chipRow} aria-label="Filter by tag">
            {tags.map((t) => {
              const on = tag === t.tag;
              return (
                <Link key={t.tag} href={toggle("tag", t.tag)} aria-pressed={on} className={`${chip} ${on ? chipOn : chipOff}`}>
                  {t.tag}
                  <span className="tabular-nums opacity-60">{t.days}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-8">
        {!searching ? (
          <p className="px-4 text-subhead text-ink-soft">
            Type a word, or pick a tag or a mood. Try the name of a friend, or a place you keep going back to.
          </p>
        ) : found === null || found.results.length === 0 ? (
          <div className="mx-auto flex max-w-sm flex-col items-center py-10 text-center">
            <MagnifyingGlass size={44} weight="light" className="text-ink-faint" aria-hidden />
            <p className="mt-4 text-title-3">Nothing found</p>
            <p className="mt-1 text-subhead text-ink-soft">
              {q.length === 1 ? "Search for at least two letters." : "No day matches that. Try another word, or remove a filter."}
            </p>
          </div>
        ) : (
          <>
            <p className="section-label">
              {found.total} {found.total === 1 ? "day" : "days"}
              {found.total > found.results.length ? `, showing the latest ${found.results.length}` : ""}
            </p>
            <ol className="grouped">
              {found.results.map((r) => {
                const feeling = moodOf(r.mood);
                return (
                  <li key={r.day}>
                    <Link href={`/journal/${r.day}`} className="row pressable items-start py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-headline">{dayWithYear(r.day)}</span>
                          {feeling && (
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-medium ${feeling.soft}`}>
                              <MoodIcon value={feeling.value} size={13} weight="fill" aria-hidden /> {feeling.label}
                            </span>
                          )}
                          {r.photos > 0 && (
                            <span className="inline-flex items-center gap-1 text-footnote text-ink-faint tabular-nums">
                              <Camera size={14} aria-hidden /> {r.photos}
                            </span>
                          )}
                        </div>
                        <ul className="mt-1 space-y-1">
                          {r.snippets.map((s, i) => (
                            <li key={i} className="text-subhead text-ink-soft">
                              <span className="mr-1.5 text-footnote font-semibold uppercase text-ink-faint">{SOURCE[s.source]}</span>
                              <Highlight text={s.text} q={q} />
                            </li>
                          ))}
                        </ul>
                        {r.activities.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {r.activities.map((a) => (
                              <span key={a} className={`rounded-full px-2 py-0.5 text-caption font-medium ${hue(a).chip}`}>
                                {a}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <CaretRight size={14} weight="bold" className="mt-1 shrink-0 text-ink-faint" aria-hidden />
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

const chipRow =
  "-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden";
const chip = "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-subhead transition-colors";
const chipOn = "bg-accent text-accent-ink";
const chipOff = "bg-sunken text-ink active:bg-fill-strong";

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
