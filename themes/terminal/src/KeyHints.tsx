// Terminal's keyboard-hint footer (lg+) and the keys it lists. Overlay-only:
// Layout.tsx imports it relatively. Every key reuses something the app
// already has: the post cards (.hz-post, data-uuid), openPost/openComposer,
// the command palette's signal, help mode and TopBar's tabs.
import { For, onSettled } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useHelpMode } from "@utsukta/spa-core/store/help-mode";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { openComposer, openPost } from "@/shared/views/modal-host";
import { setPaletteOpen } from "@/shared/views/search/search";

// Typing somewhere, or a modal (composer, post detail…) owns the keys. Only
// :modal dialogs — MobileMenu's favorites sheet is an always-mounted
// role="dialog", and a docked composer's keys land in its editor anyway.
function busy(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return true;
  const el = e.target as HTMLElement | null;
  if (el?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return true;
  return !!document.querySelector("dialog:modal");
}

// j/k: focus the next/previous post card. With none focused, start from the
// first one still on screen.
function step(dir: 1 | -1): void {
  const posts = [...document.querySelectorAll<HTMLElement>(".hz-post")];
  if (!posts.length) return;
  const cur = posts.findIndex((p) => p.contains(document.activeElement));
  const next = cur === -1
    ? Math.max(0, posts.findIndex((p) => p.getBoundingClientRect().bottom > 0))
    : Math.min(posts.length - 1, Math.max(0, cur + dir));
  const el = posts[next];
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
}

export default function KeyHints() {
  const { t } = useI18n();
  const help = useHelpMode();
  const auth = useAuth();

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy(e)) return;
      const k = e.key;
      const active = document.activeElement as HTMLElement | null;
      if (k === "j" || k === "k") step(k === "j" ? 1 : -1);
      else if (k === "Enter" && active?.classList.contains("hz-post") && active.dataset.uuid) openPost(active.dataset.uuid);
      else if (k === "n" && auth()?.uid) {
        openComposer({
          kind: "post",
          scope: "post:new",
          title: t("editor.new_post"),
          props: { profileUid: auth()!.uid },
        });
      } else if (k === "/") setPaletteOpen(true);
      else if (k === "?") (help.helpMode() ? help.exit : help.enter)();
      else if (/^[1-9]$/.test(k)) {
        const tab = document.querySelectorAll<HTMLElement>(".hz-topbar nav a.hz-topbar-tab")[Number(k) - 1];
        if (!tab) return;
        tab.click();
      } else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const hints = () => [
    ["j/k", t("layout.keys_move")],
    ["enter", t("layout.keys_open")],
    ["n", t("layout.keys_new_post")],
    ["/", t("layout.keys_search")],
    ["?", t("layout.keys_help")],
    ["1-9", t("layout.keys_tabs")],
  ];

  return (
    <footer aria-label={t("layout.keys_label")} class="hz-keyhints hidden lg:flex flex-wrap shrink-0 gap-x-6 gap-y-1 px-3 py-1">
      <For each={hints()}>
        {([key, label]) => (
          <span><kbd>{key}</kbd> {label}</span>
        )}
      </For>
    </footer>
  );
}
