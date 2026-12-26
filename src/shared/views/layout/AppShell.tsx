// The app's frame, rendered by every theme's Layout: hosts and alerts, <main>
// with its slots, the right sidebar, the phone's menu bar. A theme's own
// Layout.tsx fills the openings below and nothing else, so a change to the
// frame is made here once. How it looks is CSS on the hooks (hz-app-root,
// hz-shell-row, hz-main-col, #main-content, #right-sidebar) and two variables:
// --hz-panel-strip, how much of the folded side panel stays in view, and
// --hz-frame, the height a theme's own bars take from the window (pages that
// fill the window subtract it).
import { Show, Errored, Loading, type ParentProps, createEffect } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useLayoutChrome } from "@utsukta/spa-core/lib/useLayoutChrome";
import { useAppliedBg } from "@utsukta/spa-core/lib/background";
import { templateUsageCount, templateName } from "@utsukta/spa-core/store/widget-templates";
import { editingWidgets } from "@utsukta/spa-core/store/widget-layout";
import { notifCount } from "@utsukta/spa-core/lib/notificationCount";
import { notifyCountLimit } from "@utsukta/spa-core/store/auth-store";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
import { moduleIdForPath } from "@utsukta/spa-core/module-registry";
import { toast } from "@utsukta/spa-core/store/toast";
import { formatCount } from "@/modules/notify/rows";
import Slot from "@/shared/views/Slot";
import SiteCredits from "@/shared/views/SiteCredits";
import RemoteAuthBanner from "@/shared/views/RemoteAuthBanner";
import HelpOverlay from "@/shared/views/HelpOverlay";
import CommandPalette from "@/shared/views/search/CommandPalette";
import ToastContainer from "@/shared/views/ToastContainer";
import ConnectionRequestModalHost from "@/shared/views/ConnectionRequestModalHost";
import FeedModalHost from "@/shared/views/FeedModalHost";
import ShareModalHost from "@/shared/views/ShareModalHost";
import ModalHost from "@/shared/views/ModalHost";
import { hasMinimized } from "@/shared/views/modal-host";
import ErrorPage from "@/shared/views/ErrorPage";
import { Button, buttonClass } from "@ui/Button";
import { usePWA } from "@/pwa";
import { setAppFavorite } from "../FavoriteStar";
import { favoriteTarget, pinnedNavItems } from "./app-categories";
import MobileMenu from "./MobileMenu";
import { setMobileNavAvailable } from "./PageActions";
import FloatingActions from "./FloatingActions";
import PanelToggle from "./PanelToggle";

export type Chrome = ReturnType<typeof useLayoutChrome>;
type Opening = (chrome: Chrome) => JSX.Element;

export interface AppShellProps extends ParentProps {
  /** Across the window, above the content: a masthead, a top bar. */
  top?: Opening;
  /** Left of <main>: the rail. Without one, the leftBottom widgets lead the
   * right sidebar instead. */
  left?: Opening;
  /** In <main>'s column, above and below what scrolls. */
  aboveMain?: Opening;
  belowMain?: Opening;
  /** Across the window, below the content. */
  bottom?: Opening;
}

export default function AppShell(props: AppShellProps) {
  const { t } = useI18n();
  usePWA();

  // The hook is called once here and handed to the menu components as-is: it
  // owns singleton state (focus restoration, drag reorder, scroll tracking),
  // so a menu can't call it a second time.
  const appliedBg = useAppliedBg();
  const chrome = useLayoutChrome({ collapsiblePanel: true });
  const {
    rightOpen,
    panelShown,
    moreOpen,
    subjectNick,
    viewerRole,
    online,
    isRouting,
    navActions,
    mainRef, setMainRef,
    setRightPanelRef,
    showScrollTop,
    onMainScroll,
    activeModuleId,
    pageTemplateId,
    routeTitle,
    hidesNavChrome,
    hidesRightSidebar,
    hidesWidgetSlots,
    closeAll,
    isLocalUser,
    showsTemplateNotice,
  } = chrome;

  // On mobile, page actions move to the floating button and the ⋮ menu; if
  // the nav chrome is hidden there, PageActions keeps rendering them inline.
  // (Solid 2 forbids the synchronous pre-render write this used to do; the
  // effect lands in the same flush, before paint.)
  createEffect(hidesNavChrome, (hidden) => { setMobileNavAvailable(!hidden); });

  // u p: pin the app on screen to the favorites, or unpin it. Only in your own
  // nav: visiting a channel, the nav is that channel's tabs.
  useShortcuts("global", () => {
    const nav = chrome.navData();
    const item = viewerRole() === "owner" && chrome.navItems().find((i) => moduleIdForPath(i.path) === activeModuleId());
    if (!nav || !item) return {};
    const pinned = nav.pinned ?? [];
    const on = pinnedNavItems([item], pinned, nav.pinned_paths).length > 0;
    const target = favoriteTarget(item, [...pinned, ...(nav.featured ?? [])]);
    return {
      "nav.pin": () => {
        setAppFavorite(target, !on).catch((e) => toast.error(e instanceof Error ? e.message : t("ui.error_title")));
      },
    };
  });

  return (
    // data-*: for themes. Which module is on screen, whether the hub is out of
    // reach, whether the widgets are being arranged.
    <div
      class="hz-app-root fixed inset-0 bg-base text-txt"
      data-module={activeModuleId() || undefined}
      data-offline={online() ? undefined : ""}
      data-editing={editingWidgets() ? "" : undefined}
    >
      {/* Cover wallpaper — see .hz-wallpaper in index.css for why an <img>. */}
      <Show when={appliedBg().fit === "cover" && appliedBg().url}>
        {(url) => (
          <div class="hz-wallpaper" aria-hidden="true">
            <img src={url()} alt="" decoding="sync" />
          </div>
        )}
      </Show>
      <a
        href="#main-content"
        class="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-2 focus:left-2
               focus:px-4 focus:py-2 focus:rounded-lg focus:bg-base focus:text-txt
               focus:border focus:border-rim focus:shadow-lg focus:outline-none"
      >
        {t("layout.skip_to_content")}
      </a>
      <HelpOverlay />
      <CommandPalette navItems={chrome.navItems} />
      <ToastContainer />
      <ConnectionRequestModalHost />
      <FeedModalHost />
      <ShareModalHost />
      <ModalHost navOpen={moreOpen() || rightOpen()} />
      <Show when={isRouting()}>
        <div class="hz-routing fixed top-0 inset-x-0 z-[150] h-[2px] overflow-hidden" aria-hidden="true">
          <div class="h-full w-full bg-accent" style={{ animation: "hz-routing 1s linear infinite" }} />
        </div>
      </Show>

      <div class="hz-shell flex h-full flex-col">
        {/* ── Site-level alerts (banner landmark) ── */}
        <header>
          {/* ── Offline banner ── */}
          <Show when={!online()}>
            <div
              role="alert"
              class="hz-offline flex items-center justify-center gap-2
                   bg-warning text-warning-fg text-sm font-medium py-1.5 select-none"
            >
              <svg
                aria-hidden="true"
                class="w-4 h-4 shrink-0"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fill-rule="evenodd"
                  d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58
                   9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92z
                   M11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                  clip-rule="evenodd"
                />
              </svg>
              {t("layout.offline")}
            </div>
          </Show>

          <RemoteAuthBanner
            role={viewerRole()}
            subjectNick={subjectNick()}
            homeUrl={navActions().navhome}
          />
        </header>

        {props.top?.(chrome)}

        {/* A hidden panel keeps a strip of itself on screen from lg up (half
            the toggle's width, so the panel's edge still runs through its
            middle). Docked (xl) it keeps the strip in the flow; as a drawer
            the row reserves it, so it never covers <main>'s scrollbar. */}
        <div class={["hz-shell-row relative flex flex-1 min-h-0", { "lg:pr-(--hz-panel-strip) xl:pr-0": !hidesRightSidebar() }]}>
          {props.left?.(chrome)}

          <div class="hz-main-col relative flex min-w-0 flex-1 flex-col">
          {props.aboveMain?.(chrome)}
          {/* scrollbar-gutter:stable — always reserve the scrollbar's width so
              centered content (e.g. the composers' max-w-3xl column) doesn't
              shift sideways when a view's height crosses the overflow
              threshold, as switching card templates does. */}
          <main
            id="main-content"
            ref={setMainRef}
            tabindex="-1"
            onScroll={onMainScroll}
            // Minimized-composer pills are fixed over the bottom edge; pad so
            // the last row (and its action icons) can scroll clear of them.
            class={["flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] p-4 relative flex flex-col", {
              "pb-16 lg:pb-0": !hasMinimized(),
              "pb-28 lg:pb-10": hasMinimized(),
            }]}
          >
            <div class="flex flex-col flex-1">
              {/* Route changes swap <main> silently; without this a screen
                  reader gets no signal that the page changed. */}
              <span class="sr-only" aria-live="polite" aria-atomic="true">
                {routeTitle()}
              </span>
              <span class="sr-only" aria-live="polite" aria-atomic="true">
                {notifCount() > 0
                  ? `${formatCount(notifCount(), notifyCountLimit())} ${t("nav.notifications")}`
                  : ""}
              </span>
              <Show when={!hidesWidgetSlots()}>
                <Show when={showsTemplateNotice()}>
                  <p class="text-xs text-warning-txt bg-warning/10 border border-warning/30 rounded-lg px-2 py-1.5 mb-2">
                    {t("widgets.template_shared_notice")
                      .replace("{{name}}", templateName(pageTemplateId()!) ?? "")
                      .replace("{{count}}", String(templateUsageCount(pageTemplateId()!)))}
                  </p>
                </Show>
                <Slot name="header" moduleId={activeModuleId()} templateId={pageTemplateId()} editable />
                <Slot name="contentTop" moduleId={activeModuleId()} templateId={pageTemplateId()} editable />
              </Show>

              <div class="min-w-0">
                <Errored
                  fallback={(_, reset) => (
                    <ErrorPage code="!" title={t("ui.error_title")} text={t("ui.error_desc")}>
                      <Button variant="ghost" class="border border-rim" onClick={reset}>
                        {t("ui.try_again")}
                      </Button>
                      <a href="/hq" class={buttonClass()}>{t("ui.go_home")}</a>
                    </ErrorPage>
                  )}
                >
                  <Loading>{props.children}</Loading>
                </Errored>
              </div>
            </div>
            <Show when={!hidesWidgetSlots()}>
              <div class="hz-page-foot mt-auto">
                <Slot name="footer" moduleId={activeModuleId()} templateId={pageTemplateId()} editable />
                <SiteCredits />
              </div>
            </Show>
          </main>
          {props.belowMain?.(chrome)}
          </div>

          {/* Main action, search, ⋮ and scroll-to-top, stacked bottom-right. */}
          <FloatingActions
            showScrollTop={showScrollTop()}
            onScrollTop={() => mainRef()?.scrollTo({ top: 0, behavior: "smooth" })}
            hidesRightSidebar={hidesRightSidebar()}
            viewerRole={viewerRole()}
            activeModuleId={activeModuleId()}
          />

          {/* ── Right sidebar ──
              Off-canvas drawers (this and #app-drawer) are only translated
              off-screen, so their contents stay tabbable when closed. `inert`
              hides them from AT *and* pulls them out of the tab order;
              `aria-hidden` alone did only the first, so focus could land
              inside a subtree announced as hidden. tabindex=-1 keeps
              useLayoutChrome's focus-on-open working without adding a tab
              stop of its own.
              From lg up it belongs to the row, not the window, so its strip
              starts under a theme's top bar instead of covering its end. */}
          <Show when={!hidesRightSidebar()}>
          <aside
            id="right-sidebar"
            ref={setRightPanelRef}
            aria-label={t("layout.panel")}
            tabindex="-1"
            class={`
              fixed lg:absolute inset-y-0 right-0 z-40 w-[288px] shrink-0 p-4 pb-20 lg:pb-4 overflow-y-auto
              flex flex-col gap-4
              bg-surface border-l border-rim
              transition-[translate,margin] duration-300 ease-in-out
              xl:relative xl:flex
              ${panelShown() ? "translate-x-0" : "translate-x-full lg:translate-x-[calc(100%-var(--hz-panel-strip))] xl:translate-x-0 xl:mr-[calc(var(--hz-panel-strip)-288px)]"}
            `}
          >
            <Show when={!props.left && isLocalUser()}>
              <Slot name="leftBottom" moduleId={activeModuleId()} />
            </Show>
            <Slot
              name="right"
              moduleId={activeModuleId()}
              templateId={pageTemplateId()}
              editable
            />
            <Show when={!isLocalUser()}>
              <Slot name="rightVisitor" moduleId={activeModuleId()} />
            </Show>
          </aside>
          </Show>
          {/* Backdrop */}
          <Show when={!hidesNavChrome() && ((!hidesRightSidebar() && rightOpen()) || moreOpen())}>
            <div
              aria-hidden="true"
              class="fixed inset-0 z-30 bg-black/25 lg:hidden"
              onClick={closeAll}
            />
          </Show>

          {/* Phone: the bottom bar and the app drawer. */}
          <MobileMenu chrome={chrome} />

          {/* Right panel toggle — look per theme, see PanelToggle.tsx. */}
          <PanelToggle chrome={chrome} />
        </div>

        {props.bottom?.(chrome)}
      </div>
    </div>
  );
}
