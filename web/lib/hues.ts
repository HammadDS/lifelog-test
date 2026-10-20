// Each interest gets its own color, picked from its name so it stays the same everywhere.
// Class strings are written out in full so Tailwind can find them.
const HUES = [
  {
    card: "bg-sky-50 ring-sky-200/80 dark:bg-sky-400/[0.07] dark:ring-sky-400/20",
    chip: "bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-100",
    label: "text-sky-700 dark:text-sky-300",
  },
  {
    card: "bg-emerald-50 ring-emerald-200/80 dark:bg-emerald-400/[0.07] dark:ring-emerald-400/20",
    chip: "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-100",
    label: "text-emerald-700 dark:text-emerald-300",
  },
  {
    card: "bg-amber-50 ring-amber-200/80 dark:bg-amber-400/[0.07] dark:ring-amber-400/20",
    chip: "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-100",
    label: "text-amber-700 dark:text-amber-300",
  },
  {
    card: "bg-rose-50 ring-rose-200/80 dark:bg-rose-400/[0.07] dark:ring-rose-400/20",
    chip: "bg-rose-100 text-rose-900 dark:bg-rose-400/15 dark:text-rose-100",
    label: "text-rose-700 dark:text-rose-300",
  },
  {
    card: "bg-teal-50 ring-teal-200/80 dark:bg-teal-400/[0.07] dark:ring-teal-400/20",
    chip: "bg-teal-100 text-teal-900 dark:bg-teal-400/15 dark:text-teal-100",
    label: "text-teal-700 dark:text-teal-300",
  },
  {
    card: "bg-lime-50 ring-lime-200/80 dark:bg-lime-400/[0.07] dark:ring-lime-400/20",
    chip: "bg-lime-100 text-lime-900 dark:bg-lime-400/15 dark:text-lime-100",
    label: "text-lime-700 dark:text-lime-300",
  },
  {
    card: "bg-fuchsia-50 ring-fuchsia-200/80 dark:bg-fuchsia-400/[0.07] dark:ring-fuchsia-400/20",
    chip: "bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-400/15 dark:text-fuchsia-100",
    label: "text-fuchsia-700 dark:text-fuchsia-300",
  },
  {
    card: "bg-cyan-50 ring-cyan-200/80 dark:bg-cyan-400/[0.07] dark:ring-cyan-400/20",
    chip: "bg-cyan-100 text-cyan-900 dark:bg-cyan-400/15 dark:text-cyan-100",
    label: "text-cyan-700 dark:text-cyan-300",
  },
];

export function hue(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}
