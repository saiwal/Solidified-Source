/** Turns free text into a URL-safe slug — shared by Article/Webpage's slug fields. */
export function slugify(v: string): string {
  // Accents off first, so "Repair café" gives repair-cafe.
  return v.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
