import { For, Show, createMemo } from "solid-js";
import { Portal } from "@solidjs/web";
import { topLayer } from "@utsukta/spa-core/lib/top-layer";
import { useTheme } from "@utsukta/spa-core/lib/useTheme";
import { THEMES } from "@utsukta/spa-core/types/theme.types";
import { schemeLabel } from "@utsukta/spa-core/lib/scheme-label";
import { BiRegularPalette } from "solid-icons/bi";
import { useDropdown } from "@utsukta/spa-core/lib/useDropdown";
import { Motion, Presence, scalePreset } from "@utsukta/spa-core/lib/motion-presets";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdOutlineCheck } from "solid-icons/md";
import { IconButton } from "@ui/Button";

const ThemeToggle = () => {
  const { t } = useI18n();
  const { theme, switchTheme } = useTheme();
  const { open, toggle, floatStyle, setTriggerRef, setPanelRef } =
    useDropdown({ placement: "top-start" });

  const presetThemes = createMemo(() =>
    THEMES.filter((th) => th.id !== "custom")
      .map(({ id }) => ({ id, label: schemeLabel(id) }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }))
  );

  const isCustom = () => theme() === "custom";
  const currentLabel = () => schemeLabel(theme());

  return (
    <>
      <IconButton
        label={t("ui.theme")}
        aria-expanded={(open()) ? "true" : "false"}
        class={open() ? "bg-elevated text-txt" : ""}
        ref={setTriggerRef}
        onClick={toggle}
      >
        <BiRegularPalette size={18} />
      </IconButton>

      {/* Portal outside Presence: Presence keeps only Element children, and
          dropping the Portal's placeholder node leaves <body> unregistered for
          Solid's event delegation — the panel shows but its clicks do nothing.
          `open()` in the mount re-picks the target dialog on each open. */}
      <Portal mount={(void open(), topLayer())}>
      <Presence>
        <Show when={open()}>
          <Motion.div
            ref={(el: HTMLDivElement) => setPanelRef(el)}
            {...scalePreset}
            style={floatStyle()}
            class="z-50 w-64 bg-surface border border-rim rounded-xl shadow-xl overflow-hidden"
          >
            <div class="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted border-b border-rim flex justify-between">
              <span>{t("ui.themes")}</span>
              <span class="text-muted normal-case">{currentLabel()}</span>
            </div>

            <div class="p-2 grid grid-cols-2 gap-2 max-h-72 overflow-y-auto">
              <For each={presetThemes()}>
                {(t) => {
                  const active = () => theme() === t.id;
                  return (
                    <button
                      onClick={() => switchTheme(t.id)}
                      class={`rounded-lg border p-2 text-left transition-all
                              ${active() ? "border-accent bg-elevated" : "border-rim hover:bg-elevated"}`}
                    >
                      <div data-theme={t.id} class="rounded-md border border-rim p-2 mb-1">
                        <div class="flex gap-1 mb-1">
                          <div class="w-3 h-3 rounded bg-base border border-rim" />
                          <div class="w-3 h-3 rounded bg-surface" />
                          <div class="w-3 h-3 rounded bg-elevated" />
                          <div class="w-3 h-3 rounded bg-accent" />
                        </div>
                        <div class="h-1.5 w-full rounded bg-muted/40" />
                      </div>
                      <div class="flex items-center justify-between">
                        <span class="text-xs text-txt truncate">{t.label}</span>
                        <Show when={active()}>
                          <MdOutlineCheck class="w-3.5 h-3.5 text-accent" />
                        </Show>
                      </div>
                    </button>
                  );
                }}
              </For>
            </div>

            {/* Custom theme entry */}
            <div class="px-2 pb-2 border-t border-rim pt-2">
              <button
                onClick={() => switchTheme("custom")}
                class={`w-full rounded-lg border p-2 text-left transition-all
                        ${isCustom() ? "border-accent bg-elevated" : "border-rim hover:bg-elevated"}`}
              >
                <div data-theme="custom" class="rounded-md border border-rim p-2 mb-1">
                  <div class="flex gap-1 mb-1">
                    <div class="w-3 h-3 rounded bg-base border border-rim" />
                    <div class="w-3 h-3 rounded bg-surface" />
                    <div class="w-3 h-3 rounded bg-elevated" />
                    <div class="w-3 h-3 rounded bg-accent" />
                  </div>
                  <div class="h-1.5 w-full rounded bg-muted/40" />
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-xs text-txt">{t("ui.custom")}</span>
                  <div class="flex items-center gap-1.5">
                    <Show when={isCustom()}>
                      <MdOutlineCheck class="w-3.5 h-3.5 text-accent" />
                    </Show>
                    <span class="text-xs text-muted">{t("ui.display_settings")}</span>
                  </div>
                </div>
              </button>
            </div>
          </Motion.div>
        </Show>
      </Presence>
      </Portal>
    </>
  );
};

export default ThemeToggle;
