// Unified search: GET /spa/find (Handlers/Find.php), shared by the desktop
// Ctrl+K palette and the mobile app drawer's search. A leading `@` searches
// people (your connections), `#` a tag, `?` the help (parseTerm).
import { createSignal, type Accessor, createEffect } from "solid-js";
import { fetchHelpSearch } from "@/modules/help/api";
import { isLocalUser, useAuth } from "@utsukta/spa-core/store/auth-store";
import { useSubjectNick } from "@utsukta/spa-core/store/site-config";
import { apiFetch, apiError } from "@utsukta/spa-core/lib/fetch";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";

export type FindType = "post" | "article" | "card" | "webpage" | "wiki" | "note" | "file" | "bookmark";
export const FIND_TYPES: FindType[] = ["wiki", "article", "card", "webpage", "note", "post", "file", "bookmark"];

// Reuse the nav icons each kind already has.
export const FIND_ICON: Record<FindType, string> = {
  post: "post", article: "articles", card: "cards", webpage: "webpages", wiki: "wiki",
  note: "notepad", file: "cloud", bookmark: "bookmark",
};

export interface FindResult {
  type: FindType;
  id: string;
  title: string;
  snippet: string;
  url: string;
  created: string | null;
  external?: boolean;
}

export interface FindFilters { types: FindType[]; tag: string; dbegin: string; dend: string }
export const emptyFilters = (): FindFilters => ({ types: [], tag: "", dbegin: "", dend: "" });

/** A term's prefix mode: "@" people, "#" tag, "?" help, "" everything. */
export type SearchMode = "" | "@" | "#" | "?";
export function parseTerm(raw: string): { mode: SearchMode; q: string } {
  const m = /^\s*([@#?])(.*)$/s.exec(raw);
  return m ? { mode: m[1] as SearchMode, q: m[2].trim() } : { mode: "", q: raw.trim() };
}

const [paletteOpen, setPaletteOpen] = createSignal(false);
export { paletteOpen, setPaletteOpen };
// Opened from a module header's search icon or the mobile search bar: the
// page's own filter (usePageSearch) leads the results; `term` (what the bar
// held) or else the active filter seeds the search.
const [pageMode, setPageMode] = createSignal<{ term?: string } | null>(null);
export { pageMode, setPageMode };
export function openPageSearch(term?: string) {
  setPageMode({ term });
  setPaletteOpen(true);
}

type FindParams = FindFilters & { term: string; channel: string };

/**
 * Whose content a search covers: on another channel's page, that channel's
 * (what the viewer may see of it — works for visitors too); anywhere else,
 * your own. `channel` is "" for your own, which needs a local login.
 */
export function useSearchScope() {
  const auth = useAuth();
  const subject = useSubjectNick();
  // isLocal first: for a visitor on /channel/<nick>, auth().nick is the *page*
  // channel's nick (it comes from /spa/pconfig?channel=), not their own.
  const mine = () => !!auth()?.isLocal && auth()?.nick === subject();
  const channel = () => (subject() && !mine() ? subject() : "");
  return {
    channel,
    canSearch: () => isLocalUser() || channel() !== "",
    // Notes and bookmarks are never searchable on someone else's channel.
    types: () => (channel() ? FIND_TYPES.filter((ty) => ty !== "note" && ty !== "bookmark") : FIND_TYPES),
  };
}

async function find(p: FindParams): Promise<FindResult[]> {
  const q = new URLSearchParams({ term: p.term });
  if (p.channel) q.set("channel", p.channel);
  if (p.types.length) q.set("types", p.types.join(","));
  if (p.tag) q.set("tag", p.tag.replace(/^#/, ""));
  if (p.dbegin) q.set("dbegin", p.dbegin);
  if (p.dend) q.set("dend", p.dend);
  const res = await apiFetch(`/spa/find?${q}`);
  if (!res.ok) throw await apiError(res);
  const json = await res.json();
  return (json.data ?? json).results ?? [];
}

/** `compute()` once it has held still for 200ms; null = idle. */
function useSettled<T>(compute: () => T | null): Accessor<T | null> {
  const [settled, setSettled] = createSignal<T | null>(null);
  createEffect(compute, (p) => {
    const id = setTimeout(() => setSettled(() => p), 200);
    return () => clearTimeout(id);
  });
  return settled;
}

/** Debounced content search; idle (no request) until there's a 2+ char term or
 *  a tag. `#tag rest` searches the tag (and `rest`); `@`/`?` terms skip it. */
export function useContentSearch(
  term: Accessor<string>, filters: Accessor<FindFilters>, enabled: Accessor<boolean>,
  channel: Accessor<string> = () => "",
) {
  const settled = useSettled<FindParams>(() => {
    const { mode, q } = parseTerm(term());
    if (mode === "@" || mode === "?") return null;
    const [tag, ...rest] = mode === "#" ? q.split(/\s+/) : [filters().tag];
    const p = { ...filters(), tag, term: mode === "#" ? rest.join(" ") : q, channel: channel() };
    return enabled() && (p.term.length >= 2 || p.tag.trim() !== "") ? p : null;
  });
  const [results] = createQueryResource("find", settled, find);
  return { results, active: () => settled() !== null };
}

/** A connection, as GET /spa/connections lists it (the fields used here). */
export interface Person { id: number; name: string; address: string; url: string; photo: string }

async function findPeople(q: string): Promise<Person[]> {
  const res = await apiFetch(`/spa/connections?${new URLSearchParams({ search: q, limit: "8" })}`);
  if (!res.ok) throw await apiError(res);
  const json = await res.json();
  return json.data ?? [];
}

/** `@name` → your connections (local users only); `?topic` → the user help. */
export function usePrefixSearch(term: Accessor<string>, lang: Accessor<string>) {
  const people = useSettled(() => {
    const { mode, q } = parseTerm(term());
    return mode === "@" && q && isLocalUser() ? q : null;
  });
  const help = useSettled(() => {
    const { mode, q } = parseTerm(term());
    return mode === "?" && q.length >= 2 ? { q, lang: lang() } : null;
  });
  const [peopleRes] = createQueryResource("find-people", people, findPeople);
  const [helpRes] = createQueryResource("find-help", help, async ({ q, lang }) => (await fetchHelpSearch("user", lang, q)).results);
  return { people: peopleRes, help: helpRes, loading: () => peopleRes.loading || helpRes.loading };
}
