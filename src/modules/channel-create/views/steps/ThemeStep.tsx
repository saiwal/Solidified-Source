import { For, Show } from "solid-js";
import type { HubTheme } from "../../api/api";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdFillCheck } from "solid-icons/md";

// The hub's themes as screenshot cards (core's img/screenshot.*, as
// /admin/themes shows them). The chosen theme's own options follow in the
// Appearance step.
export default function ThemeStep(props: {
  themes: HubTheme[];
  theme: string;
  setTheme: (v: string) => void;
}) {
  const { t } = useI18n();

  return (
    <div class="space-y-3">
      <p class="text-sm text-muted">{t("channel_create.theme_desc")}</p>
      <div class="grid grid-cols-2 gap-3">
        <For each={props.themes}>
          {(th) => {
            const selected = () => props.theme === th.id;
            return (
              <button
                type="button"
                aria-pressed={selected() ? "true" : "false"}
                onClick={() => props.setTheme(th.id)}
                class={`relative rounded-lg border-2 overflow-clip bg-surface text-left transition-colors
                  ${selected() ? "border-accent" : "border-rim hover:border-rim-strong"}`}
              >
                <Show
                  when={th.screenshot}
                  fallback={
                    <div class="aspect-video bg-elevated flex items-center justify-center text-2xl font-bold text-muted">
                      {th.name.charAt(0).toUpperCase()}
                    </div>
                  }
                >
                  {(src) => <img src={src()} alt="" loading="lazy" class="aspect-video w-full object-cover object-top bg-elevated" />}
                </Show>
                <div class="p-2">
                  <span class="block text-sm font-medium text-txt truncate capitalize">{th.name}</span>
                  <Show when={th.description}>
                    <span class="text-xs text-muted line-clamp-2">{th.description}</span>
                  </Show>
                </div>
                <Show when={selected()}>
                  <div class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-accent text-accent-fg flex items-center justify-center">
                    <MdFillCheck class="w-3.5 h-3.5" />
                  </div>
                </Show>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}
