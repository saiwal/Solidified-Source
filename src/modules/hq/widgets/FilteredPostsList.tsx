// Shared body of the two configurable HQ stream cards — SavedSearchPostsWidget
// and FilterPostsWidget. Both reduce to a set of /network URL params
// (the same shape a saved search stores), so this card takes those params,
// runs them through parseNetworkParams like NetworkView does, and lists the
// newest matches. A row opens the post modal; the header links to /network
// with the same params for the full stream.

import { For, Show, onCleanup, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { MdOutlineOpen_in_new, MdOutlineRefresh, MdOutlineInbox } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { fetchNetworkStream, parseNetworkParams } from "@/modules/network/api";
import { openPost } from "@/shared/views/modal-host";
import { WidgetShell } from "@ui/WidgetShell";
import { IconButton, iconButtonClass } from "@ui/Button";
import { Avatar } from "@ui/Avatar";
import { EmptyState } from "@ui/EmptyState";
import { Skeleton } from "@ui/Skeleton";
import { useAsyncQuery } from "@utsukta/spa-core/lib/query";
import { invalidate } from "@utsukta/spa-core/lib/query-client";
import { liveSubscribeUser } from "@utsukta/spa-core/lib/live";
import AsyncBoundary from "@/shared/views/AsyncBoundary";

export type CardConfig = { count?: number; unseen?: boolean };
export const COUNTS = [5, 10] as const;

// The stream filter toggles from StreamFiltersWidget, as /network params.
// "" = no toggle (all posts), useful together with a group or forum scope.
export const PRESETS = [
  { key: "",      labelKey: "widgets.cfg_preset_all" },
  { key: "star",  labelKey: "network.starred" },
  { key: "pf",    labelKey: "network.following" },
  { key: "conv",  labelKey: "network.conversations" },
  { key: "dm",    labelKey: "network.direct_messages" },
  { key: "event", labelKey: "network.events" },
  { key: "poll",  labelKey: "network.polls" },
  { key: "rss",   labelKey: "network.rss_feeds" },
] as const;
export type PresetKey = (typeof PRESETS)[number]["key"];

// Post.body is already-rendered HTML; DOMParser never runs scripts.
function snippet(html: string): string {
  return (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").trim().slice(0, 120);
}

export function FilteredPostsList(props: {
  title: string;
  /** /network URL params; null = not configured yet (shows `empty`). */
  params: Record<string, string> | null;
  count?: number;
  empty?: JSX.Element;
}) {
  const { t, locale } = useI18n();
  // A changed filter keeps the current list up until the new one is ready.
  const key = () => ["hq-filtered", props.params] as const;
  const q = useAsyncQuery(() => ({
    queryKey: key(),
    queryFn: ({ queryKey: [, params] }) => fetchNetworkStream(parseNetworkParams(params!)).then((r) => r.items),
    enabled: !!props.params,
  }));
  const shown = () => q.data.slice(0, props.count ?? 5);
  const refetch = () => invalidate(key());
  // Live layer: a post or comment landing in our stream refetches the card,
  // debounced so a delivery burst is one request. Without live, focus refetch.
  let liveSoon: ReturnType<typeof setTimeout> | undefined;
  const offLive = liveSubscribeUser((f) => {
    if (f.type !== "item") return;
    clearTimeout(liveSoon);
    // Timer callback: a one-off read of the current params.
    liveSoon = setTimeout(() => { if (untrack(() => props.params)) void invalidate(untrack(key)); }, 1500);
  });
  onCleanup(() => { offLive(); clearTimeout(liveSoon); });
  const fetching = () => q.fetchStatus === "fetching";

  return (
    <WidgetShell
      class="flex flex-col max-h-[480px]"
      title={props.title}
      actions={
        props.params ? (
          <>
            <IconButton label={t("hq.retry")} size="sm" onClick={() => void refetch()} disabled={fetching()}>
              <MdOutlineRefresh class={["w-3.5 h-3.5", { "animate-spin": fetching() }]} />
            </IconButton>
            <a
              href={`/network?${new URLSearchParams(props.params)}`}
              class={iconButtonClass("default", "sm")}
              aria-label={t("widgets.open_in_network")}
              title={t("widgets.open_in_network")}
            >
              <MdOutlineOpen_in_new class="w-3.5 h-3.5" />
            </a>
          </>
        ) : undefined
      }
    >

      <Show when={props.params} fallback={<EmptyState size="sm" class="px-(--ws-px) pb-4">{props.empty}</EmptyState>}>
        <AsyncBoundary fallback={<div class="px-(--ws-px) pb-3.5 space-y-3"><Skeleton class="h-10" /><Skeleton class="h-10" /><Skeleton class="h-10" /></div>}>
            <Show
              when={shown().length > 0}
              fallback={<EmptyState size="sm" class="px-(--ws-px) pb-4" icon={<MdOutlineInbox class="w-7 h-7" />}>{t("widgets.no_matching_posts")}</EmptyState>}
            >
              <ul class="overflow-y-auto divide-y divide-rim border-t border-rim">
                <For each={shown()}>
                  {(post) => (
                    <li>
                      <button
                        onClick={() => openPost(post.uuid)}
                        class="w-full px-(--ws-px) py-2.5 flex items-start gap-2.5 text-left hover:bg-elevated transition-colors group"
                      >
                        <Avatar src={post.authorAvatar} name={post.authorName} size={6} />
                        <div class="flex-1 min-w-0">
                          <div class="flex items-center gap-1.5 text-xs text-muted">
                            <span class="truncate font-medium text-txt">{post.authorName}</span>
                            <Show when={post.flags.includes("unseen")}>
                              <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" aria-label={t("widgets.unread")} />
                            </Show>
                            <span class="ml-auto shrink-0">{formatPostDate(post.created, locale())}</span>
                          </div>
                          <p class="text-sm text-txt line-clamp-2 group-hover:text-accent-txt transition-colors">
                            {post.title || snippet(post.body) || t("widgets.untitled")}
                          </p>
                        </div>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
        </AsyncBoundary>
      </Show>
    </WidgetShell>
  );
}
