import type { Fact, Interest } from "@/lib/backend";
import { shortDate } from "@/lib/format";

// What sits under a remembered detail: the user's own words it came from, and the values it replaced.

/** "goal", "belief" or "preference"; plain facts get no tag. */
export function CategoryTag({ category }: { category: Fact["category"] }) {
  if (category === "fact") return null;
  return (
    <span className="ml-1.5 rounded-full bg-sunken px-2 py-0.5 align-middle text-[11px] font-medium text-ink-soft">
      {category}
    </span>
  );
}

export function FactMeta({ fact, history, timezone }: { fact: Fact; history: Interest["history"]; timezone: string }) {
  const before = history.filter((h) => h.key === fact.key && h.category === fact.category).reverse(); // most recent first
  if (!fact.quote && before.length === 0) return null;
  return (
    <div className="mt-1 space-y-0.5 text-[13px] leading-snug text-ink-faint">
      {fact.quote && (
        <p>
          <q className="italic">{fact.quote}</q> <span className="whitespace-nowrap">{shortDate(fact.learned_at, timezone)}</span>
        </p>
      )}
      {before.map((h) => (
        <p key={h.id}>
          was {h.value} until {shortDate(h.valid_to, timezone)}
        </p>
      ))}
    </div>
  );
}

const STRENGTH = { mentioned: "Mentioned", recurring: "Recurring", established: "Established" } as const;

/** "Recurring, came up on 7 days since 8 Oct": counted from the days, never guessed. */
export function strengthLabel(interest: Interest, timezone: string) {
  const n = interest.days.length;
  if (n === 0) return STRENGTH[interest.strength];
  const since = shortDate(`${interest.days[0]}T12:00:00Z`, timezone);
  return n === 1 ? `Mentioned once, on ${since}` : `${STRENGTH[interest.strength]}, came up on ${n} days since ${since}`;
}
