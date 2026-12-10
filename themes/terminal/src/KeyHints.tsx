// Terminal's keyboard-hint footer (lg+). Overlay-only: Layout.tsx imports it
// relatively. It binds nothing: it lists whatever the keymap has live right
// now (activeHints — the global keys plus the scopes of the views on screen,
// so j/k only beside a stream, the player keys only while Jellyfin plays).
// Bindings and labels come from packages/spa-core/src/keymap.json.
import { For } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { activeHints, keyLabel } from "@utsukta/spa-core/lib/shortcuts";

// "1-9" stays as written; merged keys read "j/k", ",/.", "</>".
const keysOf = (keys: string[]) => keys.map(keyLabel).join("/");

export default function KeyHints() {
  const { t } = useI18n();

  return (
    <footer aria-label={t("layout.keys_label")} class="hz-keyhints hidden lg:flex flex-wrap shrink-0 gap-x-6 gap-y-1 px-3 py-1">
      <For each={activeHints()}>
        {(h) => (
          <span><kbd>{keysOf(h.keys)}</kbd> {t(h.hint as Parameters<typeof t>[0])}</span>
        )}
      </For>
    </footer>
  );
}
