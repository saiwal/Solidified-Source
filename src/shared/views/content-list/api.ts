import { apiError, apiFetch } from "@utsukta/spa-core/lib/fetch";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import type { TopicItem } from "@/modules/graph/topics/api";
import type { ListConfig } from "./config";

async function get<T>(path: string): Promise<T> {
  const res = await apiFetch(path);
  if (!res.ok) throw await apiError(res);
  return (await res.json()).data as T;
}

/** The rows a list shows; undefined until they land. */
export function useContentList(nick: () => string | undefined, config: () => ListConfig) {
  return createQueryResource("content-list", () => {
    const c = config();
    return nick() ? { nick: nick()!, types: c.types.join(","), topic: c.topic, order: c.order, limit: String(c.count) } : null;
  }, ({ nick, ...q }) => get<{ items: TopicItem[]; more: string | null }>(`/spa/contentlist/${nick}?${new URLSearchParams(q)}`), { keepPrevious: false });
}

export const fetchListNames = (nick: string) => get<{ names: string[] }>(`/spa/contentlist/${nick}?names=1`).then((d) => d.names);
