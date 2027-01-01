// src/modules/wiki/widgets/WikiListWidget.tsx
import { createMemo, For, Show, createEffect } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { MdFillLock } from "solid-icons/md";
import { wikis, wikisLoading, wikisError, loadWikis } from "../store";
import { ListRow } from "@ui/ListRow";
import { WidgetShell } from "@ui/WidgetShell";
import { EmptyState } from "@ui/EmptyState";

export default function WikiListWidget() {
  const { t } = useI18n();
  const nick = usePageNick();

  createEffect(nick, (n) => {
    if (n) loadWikis(n);
  });

  // Once resolved, a permission error means this viewer can't see any
  // wikis on this channel at all — hide the widget rather than show empty.
  const hidden = createMemo(() => !wikisLoading() && wikisError() === "permission");

  return (
    <Show when={!hidden()}>
      <WidgetShell
        icon={
          <svg class="w-4 h-4 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"
              d="M5 5a2 2 0 012-2h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5z" />
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"
              d="M15 3v5h5M9 9h6M9 13h6M9 17h3" />
          </svg>
        }
        title={t("widgets.wiki_list")}
        actions={!wikisLoading() && wikis().length > 0 ? <span class="text-xs text-muted tabular-nums">{wikis().length}</span> : undefined}
      >

        {/* Skeleton */}
        <Show when={wikisLoading()}>
          <div class="px-(--ws-px) py-3 space-y-2 animate-pulse">
            <For each={[1, 2, 3]}>{() => <div class="h-3 bg-elevated rounded w-4/5" />}</For>
          </div>
        </Show>

        {/* Empty */}
        <Show when={!wikisLoading() && wikis().length === 0}>
          <EmptyState size="sm" class="px-(--ws-px)">{t("wiki.no_wikis")}</EmptyState>
        </Show>

        {/* List */}
        <Show when={!wikisLoading() && wikis().length > 0}>
          <ul class="divide-y divide-rim max-h-[26rem] overflow-y-auto [--row-px:var(--ws-px)]">
            <For each={wikis()}>
              {(wiki) => (
                <li>
                  <ListRow
                    href={`/wiki/${nick()}/${wiki.url_name}`}
                    title={<span class="block truncate font-medium">{wiki.name}</span>}
                    trailing={wiki.is_private && (
                      <span class="flex h-5 items-center text-muted" role="img" aria-label={t("wiki.restricted_label")} title={t("wiki.restricted_label")}>
                        <MdFillLock size={12} />
                      </span>
                    )}
                  />
                </li>
              )}
            </For>
          </ul>
        </Show>
      </WidgetShell>
    </Show>
  );
}
