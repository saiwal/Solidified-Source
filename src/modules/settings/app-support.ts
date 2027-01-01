// What an app in Settings → Integrations does in this interface. Apps are told
// apart by address: their names can be stored translated.

/** Works here without a nav page of its own: a section, a filter, a protocol. */
const SUPPORTED = new Set([
  "affinity", "chat", "diaspora", "group", "invite", "nsfw", "permcats", "pubcrawl",
  "rpost", "sources", "startpage", "suggest", "superblock", "tokens", "uexport",
]);

/** Only opens a classic page (or another site) that this interface doesn't have. */
const DEAD = new Set([
  "calc", "content_import", "defperms", "gallery", "lang", "oauth", "oauth2",
  "pdledit_gui", "randprof", "zot_probe",
  "framagit.org/hubzilla/core/issues", // Report Bug
]);

/** The address' first segment; for another site, all of it. */
function appKey(url: string, origin: string): string {
  const u = new URL(url, origin);
  return u.origin === origin ? u.pathname.split("/")[1] : u.host + u.pathname.replace(/\/$/, "");
}

/**
 * hidden  = no row: it does nothing here (an installed one stays, to be removed)
 * unknown = a row with a note. Never hide these: an addon can work without a page.
 */
export function appSupport(
  app: { url: string; installed: boolean }, origin: string, hasPage: (url: string) => boolean,
): "supported" | "hidden" | "unknown" {
  let key: string;
  try { key = appKey(app.url, origin); } catch { return "unknown"; }
  // Core's Notes app: the notepad module has its own switch, one is enough.
  if (key === "notes") return "hidden";
  if (DEAD.has(key)) return app.installed ? "unknown" : "hidden";
  return SUPPORTED.has(key) || hasPage(app.url) ? "supported" : "unknown";
}
