import { For, Show, type Component } from "solid-js";
import { Dynamic, Portal } from "@solidjs/web";
import { topLayer } from "@utsukta/spa-core/lib/top-layer";
import { createMediaQuery } from "@solid-primitives/media";
import {
  MdFillApps,
  MdFillFormat_list_bulleted, MdFillShort_text, MdFillTimeline,
  MdFillKeyboard_arrow_down, MdFillNewspaper, MdFillPhoto_album,
} from "solid-icons/md";
import type { ViewMode } from "@/shared/stream/types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createPopover } from "@utsukta/spa-core/lib/createPopover";
import { Button } from "@ui/Button";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";

type IconType = Component<{ size?: number; class?: string }>;

export const VIEW_LABELS = {
  feed: "network.feed",
  masonry: "network.grid",
  list: "network.list",
  timeline: "network.timeline",
  newspaper: "network.newspaper",
  scrapbook: "network.scrapbook",
} as const satisfies Record<ViewMode, string>;

const ALL_VIEWS: { id: ViewMode; icon: IconType }[] = [
  { id: "feed", icon: MdFillShort_text },
  { id: "masonry", icon: MdFillApps },
  { id: "list", icon: MdFillFormat_list_bulleted },
  { id: "timeline", icon: MdFillTimeline },
  { id: "newspaper", icon: MdFillNewspaper },
  { id: "scrapbook", icon: MdFillPhoto_album },
];

// Newspaper and scrapbook only exist on the channel page, which asks for them.
const STREAM_VIEWS: ViewMode[] = ["feed", "masonry", "list", "timeline"];

export default function ViewSwitcher(props: {
  viewMode: ViewMode;
  onChange: (v: ViewMode) => void;
  available?: ViewMode[];
}) {
  const { t } = useI18n();
  const { open, setOpen, ref, floating, style } = createPopover({ placement: "bottom-end" });
  // Below `sm` the toolbar is sharing one row with the sort control and the
  // compose/DM/search buttons, so the whole group collapses into one button.
  const wide = createMediaQuery("(min-width: 640px)");

  const views = () => {
    const available = props.available ?? STREAM_VIEWS;
    return ALL_VIEWS.filter((v) => available.includes(v.id));
  };

  const current = () => views().find((v) => v.id === props.viewMode) ?? views()[0];
  // Dynamic: the icon follows the picked view.
  const CurrentIcon = () => <Dynamic component={current().icon} size={15} />;

  const pick = (v: ViewMode) => { props.onChange(v); setOpen(false); };
  // u v (keymap view.toggle): the next view, wrapping.
  useShortcuts("global", () => ({
    "view.toggle": () => {
      const vs = views();
      pick(vs[(vs.findIndex((v) => v.id === current().id) + 1) % vs.length].id);
    },
  }));

  return (
    <div class="shrink-0" ref={[ref, helpable(() => "network.view_modes")]}>
      <Show
        when={wide()}
        fallback={
          <>
            <Button
              variant="ghost"
              size="sm"
              title={t(VIEW_LABELS[current().id])}
              aria-expanded={(open()) ? "true" : "false"}
              aria-haspopup="listbox"
              onClick={() => setOpen(!open())}
            >
              <CurrentIcon />
              <MdFillKeyboard_arrow_down size={14} />
            </Button>

            <Show when={open()}>
              <Portal mount={topLayer()}>
                <div
                  ref={floating}
                  style={style()}
                  role="listbox"
                  aria-label={t("widgets.activity_view")}
                  class="z-50 w-40 p-1 rounded-lg border border-rim bg-surface shadow-lg"
                >
                  <For each={views()}>
                    {(v) => (
                      <button
                        role="option"
                        aria-selected={(props.viewMode === v.id) ? "true" : "false"}
                        onClick={() => pick(v.id)}
                        class={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left
                          transition-colors
                          ${props.viewMode === v.id
                            ? "bg-accent text-accent-fg"
                            : "text-txt hover:bg-elevated"}`}
                      >
                        <v.icon size={14} />
                        <span>{t(VIEW_LABELS[v.id])}</span>
                      </button>
                    )}
                  </For>
                </div>
              </Portal>
            </Show>
          </>
        }
      >
        <div class="hz-seg flex rounded-lg border border-rim overflow-hidden shrink-0"
          role="group" aria-label={t("widgets.activity_view")}>
          <For each={views()}>
            {(v) => (
              <button
                title={t(VIEW_LABELS[v.id])}
                aria-pressed={(props.viewMode === v.id) ? "true" : "false"}
                onClick={() => props.onChange(v.id)}
                class={`px-2 py-1.5 transition-colors
                  ${props.viewMode === v.id
                    ? "bg-elevated text-txt"
                    : "bg-surface text-muted hover:bg-elevated hover:text-txt"}`}
              >
                <v.icon size={15} />
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
