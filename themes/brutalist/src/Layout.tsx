// Brutalist overlay of src/Layout.tsx (srcShadow swaps it in for
// THEME=brutalist): the shared shell with a top bar instead of the left rail.
import { Show, type ParentProps } from "solid-js";
import AppShell from "@/shared/views/layout/AppShell";
import TopBar from "@/shared/views/layout/TopBar";
import { fitVars } from "@/shared/lib/fit-vars";

// Panels that share a rule can't be glass, and there is one widget frame. The
// stored choices (own, hub's or a visited channel's) are put on <html> at boot
// and on navigation; taking them off again turns off every rule they switch.
const root = document.documentElement;
const FIXED = ["data-glass", "data-tint", "data-widget-shell"];
const unset = () => FIXED.forEach((a) => root.removeAttribute(a));
new MutationObserver(unset).observe(root, { attributeFilter: FIXED });
unset();

// Signed out, the hub introduces itself: its name is the poster beside the form.
const GATES = ["login", "logout", "password-reset", "register"];
// A hub's banner may be markup; the poster wants its words.
const words = (html = "") => new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() || "Hubzilla";

export default function Layout(props: ParentProps) {
  return (
    <AppShell
      top={(chrome) => <TopBar chrome={chrome} />}
      aboveMain={(chrome) => (
        <Show when={GATES.includes(chrome.activeModuleId() ?? "") && chrome.navData() && words(chrome.navData()?.banner)}>
          {(name) => <p class="hz-gate-poster" style={fitVars(name())}>{name()}</p>}
        </Show>
      )}
    >
      {props.children}
    </AppShell>
  );
}
