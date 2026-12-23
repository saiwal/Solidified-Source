// API: /spa/topics/:nick — see packages/spa-core/php/Api/Handlers/Topics.php.
import { apiError, apiFetch } from "@utsukta/spa-core/lib/fetch";

/** Section order; upcoming events move up (TopicView). */
export const TOPIC_TYPES = ["article", "webpage", "card", "event", "post", "note"] as const;
export type TopicType = (typeof TOPIC_TYPES)[number];

export interface TopicName { name: string; count: number; updated: string }
export interface TopicItem {
  type: TopicType;
  id: string;
  title: string;
  /** false = the title is just the text's opening words. */
  titled: boolean;
  summary: string;
  image: string | null;
  url: string;
  created: string;
  private: boolean;
  event?: { start: string | null; end: string | null; all_day: boolean; location: string };
}
export interface Topic extends TopicName {
  counts: Partial<Record<TopicType, number>>;
  items: Partial<Record<TopicType, TopicItem[]>>;
  has_more: boolean;
  related: TopicName[];
  intro: { iid: number; title: string; body: string; mimetype: string; url: string } | null;
}

async function get<T>(path: string): Promise<T> {
  const res = await apiFetch(path);
  if (!res.ok) throw await apiError(res);
  return (await res.json()).data as T;
}

export const fetchTopics = (nick: string) => get<{ topics: TopicName[] }>(`/spa/topics/${nick}`).then((d) => d.topics);

export const fetchTopic = (p: { nick: string; name: string; type: string; pages: number }) =>
  get<Topic>(`/spa/topics/${p.nick}?${new URLSearchParams({ name: p.name, type: p.type, pages: String(p.pages) })}`);

export async function setTopicIntro(nick: string, name: string, iid: number): Promise<void> {
  const res = await apiFetch(`/spa/topics/${nick}`, { method: "POST", body: JSON.stringify({ name, intro: iid }) });
  if (!res.ok) throw await apiError(res);
}

/** Same shape as Topics::path(): a slash in a name stays one. */
export const topicPath = (nick: string, name: string) => `/topic/${nick}/${name.split("/").map(encodeURIComponent).join("/")}`;

/** The topic named by a /topic/<nick>/<name> path, or "". */
export function topicFromPath(pathname: string): string {
  if (!pathname.startsWith("/topic/")) return "";
  try { return pathname.split("/").slice(3).map(decodeURIComponent).join("/"); } catch { return ""; }
}
