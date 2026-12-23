// The list's date headings. Apart from preview.ts so node can test it.
export const noteDate = (utc: string) => new Date(utc.replace(" ", "T") + "Z");

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Which heading a note sits under: "today", "week" (the 7 days before), or
 *  its month as "2026-12". */
export function noteGroup(date: Date, now = new Date()): string {
  const today = midnight(now);
  if (date.getTime() >= today) return "today";
  // Round: a day is 23 or 25 hours long at a clock change.
  if (Math.round((today - midnight(date)) / DAY) <= 7) return "week";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
