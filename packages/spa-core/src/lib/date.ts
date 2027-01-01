import { createSignal } from "solid-js";

/** The interface language for code that can't import i18n (bbcode.ts and its
 * node tests): I18nProvider mirrors it onto <html lang>. */
export const pageLang = (): string | undefined =>
  (typeof document !== "undefined" && document.documentElement.lang) || undefined;

const [tick, setTick] = createSignal(0);
let started = false;
function ensureTicking() {
  if (started) return;
  started = true;
  setInterval(() => setTick((t) => t + 1), 30000);
}

// Subscribe to the same 30s tick from components that format their own
// relative timestamps. Without this each row tends to grow its own interval,
// which in an always-mounted panel means a steady drip of unsynchronised
// re-renders rather than one shared one.
export function relativeTick(): void {
  ensureTicking();
  tick();
}

export default function formatPostDate(
  dateStr: string,
  locale = "en",
  style: Intl.RelativeTimeFormatStyle = "long",
): string {
  ensureTicking();
  tick();
  const date = new Date(dateStr + "Z");
  const now = new Date();
  const diffMs = date.getTime() - now.getTime();
  const diffSecs = Math.round(diffMs / 1000);
  const diffMins = Math.round(diffSecs / 60);
  const diffHours = Math.round(diffMins / 60);
  const diffDays = Math.round(diffHours / 24);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style });
  if (Math.abs(diffSecs) < 60)  return rtf.format(diffSecs, "second");
  if (Math.abs(diffMins) < 60)  return rtf.format(diffMins, "minute");
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, "hour");
  if (Math.abs(diffDays) < 7)   return rtf.format(diffDays, "day");
  if (Math.abs(diffDays) < 30)  return rtf.format(Math.round(diffDays / 7), "week");
  if (Math.abs(diffDays) < 365) return rtf.format(Math.round(diffDays / 30), "month");
  return rtf.format(Math.round(diffDays / 365), "year");
}

/** "5m", "3h", "2d": a span of time in its largest unit, in the app's language. */
export function shortSpan(seconds: number, locale = "en"): string {
  let n = Math.max(0, Math.round(seconds)), unit = "second";
  for (const [size, next] of [[60, "minute"], [60, "hour"], [24, "day"]] as const) {
    if (n < size) break;
    n = Math.round(n / size);
    unit = next;
  }
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "narrow" }).format(n);
}

/** Hub times are UTC without saying so ("2027-01-01 09:00:00"). */
export const utcDate = (utc: string): Date => new Date(utc.replace(" ", "T") + "Z");

/** Calendar days from `when` to `now`: 0 today, 1 yesterday, whatever the hour. */
export function dayAge(when: Date, now = new Date()): number {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((day(now) - day(when)) / 864e5); // rounded: a clock change makes a 23h day
}

/** "23 Dec", with the year once it could be read as another one's. */
export function shortDate(
  when: Date,
  locale = "en",
  { time = false, now = new Date() }: { time?: boolean; now?: Date } = {},
): string {
  return when.toLocaleString(locale, {
    day: "numeric",
    month: "short",
    ...(Math.abs(dayAge(when, now)) > 300 && { year: "numeric" }),
    ...(time && { hour: "numeric", minute: "2-digit" }),
  });
}

/** The time of a list row: "5m", "3h", "4d", then the date after a week. */
export function listDate(when: Date, locale = "en", now?: Date): string {
  if (!now) relativeTick();
  const at = now ?? new Date();
  const secs = (at.getTime() - when.getTime()) / 1000;
  return secs < 7 * 86400 ? shortSpan(secs, locale) : shortDate(when, locale, { now: at });
}
