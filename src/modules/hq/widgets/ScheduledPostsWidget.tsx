import { For, Show, createOptimistic, action } from "solid-js";
import { MdOutlineSchedule } from "solid-icons/md";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { currentLocale, useI18n } from "@utsukta/spa-core/i18n";
import { ComposerKindIcon } from "@/shared/editor/components/ComposerModal";

import { openPost } from "@/shared/views/modal-host";
import { Button } from "@ui/Button";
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
    .slice(0, 80);
}

function publishAt(created: string): string {
  return new Date(created.replace(" ", "T") + "Z").toLocaleString(currentLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * Delayed-publish queue (composer "publish at" posts, item_delayed = 1).
 * Renders nothing at all when the queue is empty — the widget only appears
 * while there is something scheduled.
 */
export default function ScheduledPostsWidget() {
  const { t } = useI18n();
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

        <div class="flex-1 min-h-0 overflow-y-auto divide-y divide-rim">
          <For each={posts()}>
            {(post) => (
              <div
                class="px-(--ws-px) py-2.5 hover:bg-elevated transition-colors cursor-pointer"
                onClick={() => openPost(post.uuid, { onClose: () => void load() })}
              >
                {/* The queue mixes wall posts and DMs — the same glyphs the
                    composer header and dock pills use, so a kind reads the same
                    wherever it appears. */}
                <div class="flex items-start gap-2">
                  <span
                    class="shrink-0 mt-0.5"
                    title={post.dm ? t("editor.dm_new_message") : t("editor.new_post")}
                  >
                    <ComposerKindIcon kind={post.dm ? "dm" : "post"} />
                  </span>
                  <div class="min-w-0 flex-1">
                    <Show when={post.title}>
                      <p class="text-xs font-medium text-txt truncate leading-snug">
                        {post.title}
                      </p>
                    </Show>
                    <p class="text-xs text-muted truncate">{makePreview(post.body)}</p>
                  </div>
                </div>

                <div class="flex items-center justify-between gap-2 mt-1.5">
                  <span class="flex items-center gap-1 text-[0.6875rem] text-muted truncate" title={t("hq.scheduled_for")}>
                    <MdOutlineSchedule size={11} class="shrink-0" />
                    {publishAt(post.created)}
                  </span>
                  <div class="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(e) => { e.stopPropagation(); void act(post.uuid, "publish"); }}
                    >
                      {t("hq.publish_now")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(e) => { e.stopPropagation(); void act(post.uuid, "delete"); }}
                    >
                      {t("hq.cancel_scheduled")}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </For>
        </div>
      </WidgetShell>

    </Show>
    </AsyncBoundary>
  );
}
