import { For, Show, createOptimistic, action } from "solid-js";
import { MdFillDelete, MdOutlineSend } from "solid-icons/md";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useI18n } from "@utsukta/spa-core/i18n";
import { shortDate, utcDate } from "@utsukta/spa-core/lib/date";
import { ComposerKindIcon } from "@/shared/editor/components/ComposerModal";

import { openPost } from "@/shared/views/modal-host";
import { IconButton } from "@ui/Button";
import { ListRow } from "@ui/ListRow";
import { WidgetShell } from "@ui/WidgetShell";
import { useAsyncQuery } from "@utsukta/spa-core/lib/query";
import { invalidate } from "@utsukta/spa-core/lib/query-client";
import AsyncBoundary from "@/shared/views/AsyncBoundary";

type ScheduledPost = {
  iid: number;
  uuid: string;
  mid: string;
  title: string;
  body: string;
  created: string; // UTC publish time
  /** item_private = 2 — a direct message rather than a wall post. */
  dm?: boolean;
};

function makePreview(body: string): string {
  return body
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/**
 * Delayed-publish queue (composer "publish at" posts, item_delayed = 1).
 * Renders nothing at all when the queue is empty — the widget only appears
 * while there is something scheduled.
 */
export default function ScheduledPostsWidget() {
  const { t, locale } = useI18n();
  // Cached, so the widget is there on return to HQ instead of popping in
  // after its fetch. A failed fetch throws → no data → stays hidden.
  const key = ["hq-scheduled"] as const;
  const q = useAsyncQuery(() => ({
    queryKey: key,
    queryFn: async () => {
      const res = await apiFetch("/spa/scheduled");
      if (!res.ok) throw new Error(String(res.status));
      return ((await res.json()) as { data?: ScheduledPost[] }).data ?? [];
    },
    staleTime: 0, // posts are scheduled from the composer
  }));
  const load = () => void invalidate(key);
  // The queue, with a publish/cancel taking the row out at once; a failed
  // request puts it back on its own.
  const [posts, setPosts] = createOptimistic((): ScheduledPost[] => q.data);

  // It was never published, so nothing of it is left anywhere else.
  const remove = (uuid: string) => {
    if (confirm(t("hq.confirm_delete_scheduled"))) void act(uuid, "delete");
  };

  const act = action(function* (uuid: string, what: "publish" | "delete") {
    setPosts((p) => p.filter((x) => x.uuid !== uuid));
    const res: Response = yield apiFetch(`/spa/scheduled/${what}`, {
      method: "POST",
      body: JSON.stringify({ uuid }),
    });
    if (!res.ok) return;
    yield invalidate(key);
  });

  return (
    <AsyncBoundary quiet>
    <Show when={posts().length > 0}>
      <WidgetShell
        class="flex flex-col max-h-[480px]"
        title={t("hq.scheduled")}
        actions={<span class="text-xs text-muted tabular-nums">{posts().length}</span>}
      >

        <ul class="flex-1 min-h-0 overflow-y-auto divide-y divide-rim [--row-px:var(--ws-px)]">
          <For each={posts()}>
            {(post) => {
              const at = () => utcDate(post.created);
              const kind = () => t(post.dm ? "editor.dm_new_message" : "editor.new_post");
              return (
                <li>
                  <ListRow
                    // The queue mixes wall posts and DMs — the same glyphs the
                    // composer header and dock pills use, so a kind reads the
                    // same wherever it appears.
                    leading={
                      <span class="block mt-0.5" role="img" aria-label={kind()} title={kind()}>
                        <ComposerKindIcon kind={post.dm ? "dm" : "post"} />
                      </span>
                    }
                    title={
                      <span class={`font-medium ${post.title ? "block truncate" : "line-clamp-2 break-words"}`}>
                        {post.title || makePreview(post.body)}
                      </span>
                    }
                    subtitle={post.title && <span class="block truncate">{makePreview(post.body)}</span>}
                    time={
                      <time datetime={at().toISOString()} title={`${t("hq.scheduled_for")} ${at().toLocaleString(locale())}`}>
                        {shortDate(at(), locale(), { time: true })}
                      </time>
                    }
                    onClick={() => openPost(post.uuid, { onClose: () => void load() })}
                    actions={
                      <>
                        <IconButton label={t("hq.publish_now")} size="sm" onClick={() => void act(post.uuid, "publish")}>
                          <MdOutlineSend size={14} />
                        </IconButton>
                        <IconButton label={t("hq.delete_scheduled")} variant="danger" size="sm" onClick={() => remove(post.uuid)}>
                          <MdFillDelete size={14} />
                        </IconButton>
                      </>
                    }
                  />
                </li>
              );
            }}
          </For>
        </ul>
      </WidgetShell>

    </Show>
    </AsyncBoundary>
  );
}
