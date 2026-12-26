import { Show } from "solid-js";
import type { useLayoutChrome } from "@utsukta/spa-core/lib/useLayoutChrome";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import { useI18n } from "@utsukta/spa-core/i18n";
import { notifCount } from "@utsukta/spa-core/lib/notificationCount";
import { notifyCountLimit } from "@utsukta/spa-core/store/auth-store";
import { formatCount } from "@/modules/notify/rows";
import { look } from "./panel-toggle-look";

/**
 * The right-panel toggle every root Layout renders (solidified and the
 * overlay themes). Behaviour lives here; the look (shape, colours, offsets,
 * content) is `panel-toggle-look.tsx`, which an overlay theme shadows with its
 * own `themes/<slug>/src/shared/views/layout/panel-toggle-look.tsx`.
 *
 * Absolute inside the layout's `relative` content row, so a look's `top-*`
 * counts from below any top bar or masthead, and a look's `right-*` rides
 * the 288px panel. lg up (mobile has the bottom bar's own toggle), except
 * "compact", which hides that bar. On xl it folds the docked panel away
 * (useLayoutChrome `collapsiblePanel`).
 */
export default function PanelToggle(props: { chrome: ReturnType<typeof useLayoutChrome> }) {
  const { t } = useI18n();
  const { panelShown, togglePanel, hidesRightSidebar, showsMobileSidebarFab } = props.chrome;
  // The unread count shows on the toggle only while the panel is
  // hidden (that's when the notifications widget can't be seen).
  const count = () =>
    !panelShown() && notifCount() > 0 ? formatCount(notifCount(), notifyCountLimit()) : undefined;
  return (
    <Show when={!hidesRightSidebar()}>
      <button
        type="button"
        onClick={togglePanel}
        aria-expanded={panelShown() ? "true" : "false"}
        aria-controls="right-sidebar"
        aria-label={panelShown() ? t("layout.close_panel") : count() ? `${t("layout.open_panel")}, ${count()} ${t("nav.notifications")}` : t("layout.open_panel")}
        ref={helpable(() => "nav.panel")}
        class={`hz-panel-toggle absolute z-50 ${showsMobileSidebarFab() ? "flex" : "hidden lg:flex"}
                ${look.button(panelShown(), count())}`}
      >
        <span class={look.inner}>{look.content(panelShown(), t, count())}</span>
      </button>
    </Show>
  );
}
