// Settings form for channel.feed: which layouts to include (one = no view
// switcher), and for the newspaper which categories get a section, in the
// order they're ticked. None ticked = no sections.

import { createSignal, For, Show, untrack } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import type { WidgetConfigProps } from "@utsukta/spa-core/types/module.types";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { useI18n } from "@utsukta/spa-core/i18n";
import { fetchCategories } from "@/shared/stream/components/CategoryWidget";
import type { ViewMode } from "@/shared/stream/types";
import { VIEW_LABELS } from "@/shared/stream/filters/ViewSwitcher";
import { FEED_VIEWS, includedViews } from "../feed-views";
import { Button } from "@ui/Button";

export default function ChannelFeedConfig(props: WidgetConfigProps) {
  const { t } = useI18n();
  const nick = usePageNick();
  // One-time seeds from the saved config; the form owns the values after that.
  const [views, setViews] = createSignal<ViewMode[]>(untrack(() => includedViews(props.config)));
  const [picked, setPicked] = createSignal<string[]>(
    untrack(() => (Array.isArray(props.config.categories) ? props.config.categories.map(String) : [])),
  );

  const [categories] = createAsyncResource(
    "channel-newspaper-categories",
    () => nick() || null,
    (n) => fetchCategories({ channelNick: n, type: "posts" }),
  );

  const toggle = (slug: string, on: boolean) =>
    setPicked((p) => (on ? [...p, slug] : p.filter((s) => s !== slug)));

  const toggleView = (view: ViewMode, on: boolean) =>
    setViews((vs) => FEED_VIEWS.filter((v) => (v === view ? on : vs.includes(v))));

  return (
    <div class="flex flex-col gap-2">
      <fieldset class="flex flex-col gap-1">
        <legend class="text-xs text-muted">{t("widgets.cfg_feed_views")}</legend>
        <p class="text-[0.6875rem] text-subtle">{t("widgets.cfg_feed_views_hint")}</p>
        <div class="flex flex-wrap gap-x-3 gap-y-1 mt-1">
          <For each={FEED_VIEWS}>
            {(v) => (
              <label class="flex items-center gap-1.5 text-xs text-txt">
                <input
                  type="checkbox"
                  checked={views().includes(v)}
                  onChange={(e) => toggleView(v, e.currentTarget.checked)}
                  class="accent-[var(--color-accent)]"
                />
                {t(VIEW_LABELS[v])}
              </label>
            )}
          </For>
        </div>
      </fieldset>
      <Show when={views().includes("newspaper")}>
        <fieldset class="flex flex-col gap-1">
          <legend class="text-xs text-muted">{t("widgets.cfg_newspaper_sections")}</legend>
          <p class="text-[0.6875rem] text-subtle">{t("widgets.cfg_newspaper_sections_hint")}</p>
          <AsyncBoundary><Show when={(categories() ?? []).length > 0} fallback={<p class="text-xs text-muted">{t("widgets.cfg_no_categories")}</p>}>
            <div class="flex flex-wrap gap-x-3 gap-y-1 mt-1 max-h-48 overflow-y-auto">
              <For each={categories()}>
                {(c) => (
                  <label class="flex items-center gap-1.5 text-xs text-txt">
                    <input
                      type="checkbox"
                      checked={picked().includes(c.slug)}
                      onChange={(e) => toggle(c.slug, e.currentTarget.checked)}
                      class="accent-[var(--color-accent)]"
                    />
                    {c.name}
                    <Show when={picked().includes(c.slug)}>
                      <span class="text-[0.625rem] text-subtle">#{picked().indexOf(c.slug) + 1}</span>
                    </Show>
                  </label>
                )}
              </For>
            </div>
          </Show></AsyncBoundary>
        </fieldset>
      </Show>
      <Button
        size="sm"
        class="self-end"
        disabled={!views().length}
        onClick={() => props.onSave({ views: views(), ...(picked().length ? { categories: picked() } : {}) })}
      >
        {t("widgets.cfg_save")}
      </Button>
    </div>
  );
}
