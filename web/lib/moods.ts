// The five moods, with the colors used everywhere a mood shows up (picker, calendar, year view).
// Class strings are written out in full so Tailwind can find them.
export const MOODS = [
  { value: 1, label: "Rough", fill: "bg-rose-400 dark:bg-rose-500", soft: "bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-100" },
  { value: 2, label: "Low", fill: "bg-orange-300 dark:bg-orange-500", soft: "bg-orange-100 text-orange-900 dark:bg-orange-500/20 dark:text-orange-100" },
  { value: 3, label: "Okay", fill: "bg-amber-200 dark:bg-amber-400", soft: "bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100" },
  { value: 4, label: "Good", fill: "bg-lime-300 dark:bg-lime-500", soft: "bg-lime-100 text-lime-900 dark:bg-lime-500/20 dark:text-lime-100" },
  { value: 5, label: "Great", fill: "bg-emerald-400 dark:bg-emerald-500", soft: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100" },
] as const;

export function mood(value: number | null | undefined) {
  return MOODS.find((m) => m.value === value) ?? null;
}
