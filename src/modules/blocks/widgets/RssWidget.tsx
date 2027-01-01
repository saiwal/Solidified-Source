// RSS/Atom feed widget (config: { url, count }). Feeds are fetched and parsed
// server-side via GET /spa/rss-feed — browsers can't fetch cross-origin feeds.

import { apiError } from "@utsukta/spa-core/lib/fetch";
import { For, Show } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import ListTime from "@/shared/views/ListTime";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";
import { editingWidgets } from "@utsukta/spa-core/store/widget-layout";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Card } from "@ui/Card";
import { ListRow } from "@ui/ListRow";
import { WidgetShell } from "@ui/WidgetShell";
import { Spinner } from "@ui/Spinner";

interface FeedItem {
  title: string;
  link: string;
  published: string | null;
}

interface Feed {
  title: string;
  link: string | null;
  items: FeedItem[];
}

async function fetchFeed(params: { url: string; count: number }): Promise<Feed> {
  const u = new URL("/spa/rss-feed", window.location.origin);
  u.searchParams.set("url", params.url);
  u.searchParams.set("limit", String(params.count));
  const res = await fetch(u.toString());
  if (!res.ok) throw await apiError(res);
  const json = await res.json();
  return (json.data ?? json) as Feed;
}

export default function RssWidget(props: WidgetProps) {
  const { t } = useI18n();
  const url = () => String(props.config?.url ?? "");
  const count = () => Math.max(1, Math.min(10, Number(props.config?.count ?? 5)));

  const [feed, { peek }] = createAsyncResource(
    "rss-feed",
    () => (url() ? { url: url(), count: count() } : null),
    fetchFeed,
  );

  return (
    <Show
      when={url()}
      fallback={
        <Show when={editingWidgets()}>
          <Card class="px-(--ws-px) py-3">
            <p class="text-xs text-muted">{t("widgets.not_configured")}</p>
          </Card>
        </Show>
      }
    >
      <WidgetShell
        title={
          <Show when={peek()?.link} fallback={peek()?.title || t("widgets.rss_feed")}>
            <a href={peek()!.link!} target="_blank" rel="noopener noreferrer" class="hover:text-accent transition-colors">
              {peek()?.title || t("widgets.rss_feed")}
            </a>
          </Show>
        }
      >

        <AsyncBoundary
          fallback={
            <div class="flex justify-center py-6">
              <Spinner size="lg" tone="muted" label={t("ui.loading")} />
            </div>
          }
          error={<p class="px-(--ws-px) py-3 text-xs text-muted">{t("widgets.load_error")}</p>}
        >
          <Show
            when={(feed()?.items.length ?? 0) > 0}
            fallback={<p class="px-(--ws-px) py-3 text-xs text-muted">{t("widgets.rss_empty")}</p>}
          >
            <ul class="divide-y divide-rim max-h-[26rem] overflow-y-auto [--row-px:var(--ws-px)]">
              <For each={feed()!.items}>
                {(item) => (
                  <li>
                    <ListRow
                      href={item.link}
                      external
                      title={<span class="line-clamp-2 font-medium">{item.title || item.link}</span>}
                      time={item.published && <ListTime when={new Date(item.published)} />}
                    />
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </AsyncBoundary>
      </WidgetShell>
    </Show>
  );
}
