// The key line at the bottom of the window: what the keyboard does here, right
// now. One quiet row, from lg up. Its hints come from the live keymap (the
// user's own keys included); one that doesn't fit is left out whole (index.css),
// and what the focused post prints in its own rule isn't said twice. Screen
// readers get the "?" sheet, which lists the same keys.
import { For, Show, createMemo } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { notifCount } from "@utsukta/spa-core/lib/notificationCount";
import { bindings, keyLabel, liveHints } from "@utsukta/spa-core/lib/shortcuts";
import { notifyCountLimit } from "@utsukta/spa-core/store/auth-store";
import { formatCount } from "@/modules/notify/rows";
import { openKeysSheet } from "@/shared/views/layout/KeyShortcuts";
import { pagePrimary, pageSearch } from "@/shared/views/layout/PageActions";

/** On the focused post already (key cells), or at the right end of the line. */
const ELSEWHERE = ["like", "dislike", "boost", "star", "reply", "menu", "shortcuts"];

/** j, k → "j/k"; a family of pairs (g n, g m…) → "g …" */
function together(keys: string[]): string {
  const first = keys[0].split(" ")[0];
  const family = keys.length > 1 && keys.every((k) => k.startsWith(`${first} `));
  return family ? `${keyLabel(first)} …` : keys.map(keyLabel).join("/");
}

export default function StatusLine() {
  const { t } = useI18n();
  const hints = createMemo(() => {
    const all = liveHints();
    // In a field the letters write; only chords work there.
    const typing = document.activeElement?.matches("input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]");
    // Bound on every page, but they need something the page declares.
    const missing = [...ELSEWHERE, ...(pagePrimary() ? [] : ["primary"]), ...(pageSearch() ? [] : ["page_search"])];
    return all.filter((h) => !missing.includes(h.hint.replace("layout.keys_", "")) && (!typing || h.keys[0].startsWith("mod+")));
  });
  const sheetKey = () => bindings().find((b) => b.action === "keys.sheet")?.key;

  return (
    <div class="hz-statusline">
      <span class="hz-statusline-keys" aria-hidden="true">
        <For each={hints()}>
          {(h) => <span data-scope={h.scope}><b>{together(h.keys)}</b> {t(h.hint as "layout.keys_move")}</span>}
        </For>
      </span>
      <Show when={notifCount() > 0}>
        <a href="/notifications"><b>{formatCount(notifCount(), notifyCountLimit())}</b> {t("nav.notifications")}</a>
      </Show>
      <button type="button" onClick={openKeysSheet}>
        <Show when={sheetKey()}>{(k) => <><b>{keyLabel(k())}</b> </>}</Show>
        {t("layout.keys_shortcuts")}
      </button>
    </div>
  );
}
