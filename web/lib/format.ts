// Date helpers. Every function takes the user's time zone, so the server render and the browser agree.

const DAY = 24 * 60 * 60 * 1000;

function parts(date: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** "2026-10-19" in the user's zone, for grouping messages by day. */
export function dayKey(iso: string, tz: string) {
  return parts(new Date(iso), tz);
}

/** "Today", "Yesterday", or "Monday 12 October". */
export function dayLabel(iso: string, tz: string, now = new Date()) {
  const key = dayKey(iso, tz);
  if (key === parts(now, tz)) return "Today";
  if (key === parts(new Date(now.getTime() - DAY), tz)) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(
    new Date(iso),
  );
}

/** "21:04" */
export function timeLabel(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}


/** "12 Oct" */
export function shortDate(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(new Date(iso));
}


/** "today", "yesterday", "4 days ago", "3 weeks ago", "in August" */
export function relative(iso: string, tz: string, now = new Date()) {
  const label = dayLabel(iso, tz, now);
  if (label === "Today" || label === "Yesterday") return label.toLowerCase();
  const days = Math.round((now.getTime() - new Date(iso).getTime()) / DAY);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  const weeks = Math.round(days / 7);
  if (days < 35) return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  return `in ${new Intl.DateTimeFormat("en-GB", { timeZone: tz, month: "long" }).format(new Date(iso))}`;
}


/** Time-of-day greeting in the user's zone. */
export function greeting(tz: string, now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(now));
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

// --- plain calendar dates ("YYYY-MM-DD"), no time zone involved once you have one ---

/** Today's date in the user's zone. */
export function todayIn(tz: string, now = new Date()) {
  return parts(now, tz);
}

function utc(day: string) {
  return new Date(`${day}T00:00:00Z`);
}

export function addDays(day: string, n: number) {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Monday ... 6 = Sunday */
export function weekdayIndex(day: string) {
  return (utc(day).getUTCDay() + 6) % 7;
}

export function mondayOf(day: string) {
  return addDays(day, -weekdayIndex(day));
}

/** "2026-10" -> last day, e.g. "2026-10-31" */
export function monthEnd(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** "October 2026" for a "2026-10" month */
export function monthTitle(month: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }).format(utc(`${month}-01`));
}

/** "Monday 19 October" for a plain date */
export function longDay(day: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(utc(day));
}

/** "Mon 19 Oct" for a plain date */
export function shortDay(day: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(utc(day));
}

/** "Sun 19 Oct 2025" for a plain date */
export function dayWithYear(day: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(utc(day));
}
