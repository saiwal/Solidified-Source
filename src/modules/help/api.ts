// src/modules/help/api.ts
import { apiFetch } from "@utsukta/spa-core/lib/fetch";

// ── types ─────────────────────────────────────────────────────────────────────

export interface NavNode {
  slug: string;
  label: string;
  path: string;        // topic slug relative to lang root, e.g. "network/advanced"
  hasContent: boolean;
  children: NavNode[];
}

export interface NavResponse {
  tree: NavNode[];
  langs: string[];
  section: string;
  lang: string;
}

export interface TopicResponse {
  html: string;
  title: string;
  topic: string;
  section: string;
  lang: string;
  langs: string[];
}

// ── fetchers ──────────────────────────────────────────────────────────────────

export async function fetchNav(section: string, lang: string): Promise<NavResponse> {
  const res  = await apiFetch(`/spa/help/nav?section=${section}&lang=${encodeURIComponent(lang)}`);
  const json = await res.json();
  return (json.data ?? json) as NavResponse;
}

export async function fetchTopic(section: string, lang: string, topic: string): Promise<TopicResponse> {
  const res  = await apiFetch(
    `/spa/help/topic?section=${section}&lang=${encodeURIComponent(lang)}&topic=${encodeURIComponent(topic)}`
  );
  const json = await res.json();
  return (json.data ?? json) as TopicResponse;
}

export interface HelpSearchResult {
  path: string;
  title: string;
  snippet: string;
}

export interface HelpSearchResponse {
  results: HelpSearchResult[];
  query: string;
  section: string;
  lang: string;
}

export async function fetchHelpSearch(section: string, lang: string, q: string): Promise<HelpSearchResponse> {
  const res  = await apiFetch(
    `/spa/help/search?section=${section}&lang=${encodeURIComponent(lang)}&term=${encodeURIComponent(q)}`
  );
  const json = await res.json();
  return (json.data ?? json) as HelpSearchResponse;
}

const SECTIONS = ["user", "admin", "dev"];

/**
 * "/help/<section>/<...topic>" → its section and topic. A section that isn't
 * one of ours falls back to the user guide with no topic: core's Help module
 * sends a hard load of a bare /help to /help/about (and old links point at
 * /help/about/about), which used to ask the API for a section "about".
 */
export function helpPath(pathname: string): { section: string; topic: string } {
  const parts = pathname.replace(/^\/help\/?/, "").split("/").filter(Boolean);
  return SECTIONS.includes(parts[0])
    ? { section: parts[0], topic: parts.slice(1).join("/") }
    : { section: "user", topic: "" };
}
