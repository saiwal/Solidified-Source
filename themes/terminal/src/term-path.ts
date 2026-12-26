// Where you are, the way a shell prints it: ~ is your own channel, ~priya one
// you visit, then the page and the folder or name you opened. Ids say nothing
// to a reader, so they are left out.
const ID = /^(\d+|[0-9a-f-]{20,}|b64\..*)$/i;
// Only where the url's word isn't the page's own.
const PAGE: Record<string, string> = { hq: "", channel: "", cdav: "", cloud: "files", display: "post", item: "post" };

const plain = (s: string) => {
  try { return decodeURIComponent(s); } catch { return s; }
};

/** Core writes a wiki's "Garden plans" as Garden(20)plans: other characters as their bytes in hex. */
const wikiName = (s: string) => plain(s.replace(/\(((?:[0-9a-f]{2})+)\)/g, (_, hex: string) => hex.replace(/../g, "%$&")));

export function termPath(pathname: string, nick = "", me = ""): string {
  const [page = "", ...rest] = pathname.split("/").filter(Boolean).map(plain);
  if (nick && rest[0] === nick) rest.shift();
  // A folder or wiki page may well be called "2026".
  const names = page === "wiki" ? rest.map(wikiName) : page === "cloud" ? rest : rest.filter((s) => !ID.test(s));
  return [`~${nick === me ? "" : nick}`, PAGE[page] ?? page, ...names].filter(Boolean).join("/");
}
