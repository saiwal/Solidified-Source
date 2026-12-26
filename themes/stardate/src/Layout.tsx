// Stardate overlay of solidified's src/Layout.tsx (THEME=stardate; see
// docs/dev/en/5-extending/theme-scaffold.md "Overlay themes"): the shared
// shell in a frame of its own. An elbow column around DesktopMenu, a bar
// across the top and bottom of the main column, and the concave joints where
// they meet. The page's own tabs and actions move into the top bar by CSS
// alone (./index.css "Docking"). Below lg only a slim top bar is left.
import { Show, createSignal, type ParentProps } from "solid-js";
import { MdFillVolume_off, MdFillVolume_up, MdOutlineExpand_less } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { notifCount } from "@utsukta/spa-core/lib/notificationCount";
import { bindings } from "@utsukta/spa-core/lib/shortcuts";
import { notifyCountLimit } from "@utsukta/spa-core/store/auth-store";
import AppShell, { type Chrome } from "@/shared/views/layout/AppShell";
import DesktopMenu from "@/shared/views/layout/DesktopMenu";
import BrandBlock from "@/shared/views/layout/BrandBlock";
import { formatCount } from "@/modules/notify/rows";
import { stardate } from "./stardate";
import { beep, soundOn, toggleSound, useArrivalSound } from "./sounds";
import "./scheme-lock";

// One tick a minute, on the minute, for both readouts: the clock in the elbow
// and the stardate in the top bar.
const [now, setNow] = createSignal(new Date());
const nextMinute = () => setTimeout(() => { setNow(new Date()); nextMinute(); }, 60_000 - (Date.now() % 60_000));
nextMinute();

function Rail(props: { chrome: Chrome }) {
  const { t, locale } = useI18n();
  // The numbers on the nav blocks are the keys that open them, so they show
  // only while those keys work (Settings → Keyboard can switch them off).
  const keyed = () => bindings().some((b) => b.action === "nav.tab" && b.key === "1-9");
  return (
    <Show when={!props.chrome.hidesNavChrome()}>
      <div class="hz-lcars-left hidden lg:flex" data-keyed={keyed() ? "" : undefined}>
        {/* The brand sits in the elbow; DesktopMenu's own copy is hidden in
            ./index.css. */}
        <div class="hz-lcars-elbow hz-lcars-elbow-top">
          <BrandBlock banner={props.chrome.navData()?.banner} logoUrl={props.chrome.navData()?.sitelogo} />
        </div>
        <DesktopMenu chrome={props.chrome} />
        {/* The clock, on the switch for the sounds (./sounds.ts). */}
        <button
          type="button"
          class="hz-lcars-elbow hz-lcars-elbow-bottom hz-lcars-sound"
          aria-label={t("layout.sounds")}
          title={t("layout.sounds")}
          aria-pressed={soundOn() ? "true" : "false"}
          onClick={toggleSound}
        >
          <span aria-hidden="true">{now().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</span>
          <Show when={soundOn()} fallback={<MdFillVolume_off size={22} aria-hidden="true" />}>
            <MdFillVolume_up size={22} aria-hidden="true" />
          </Show>
        </button>
      </div>
    </Show>
  );
}

function TopRail(props: { chrome: Chrome }) {
  const { locale } = useI18n();
  return (
    <Show when={!props.chrome.hidesNavChrome()}>
      <div class="hz-lcars-bar hz-lcars-bar-top" aria-hidden="true">
        <i class="seg" />
        <b class="label">{props.chrome.routeTitle()}</b>
        <i class="seg alt" />
        <b class="num" title={now().toLocaleDateString(locale(), { dateStyle: "full" })}>{stardate(now())}</b>
        <i class="seg cap alt2" />
      </div>
      <i class="hz-lcars-joint hz-lcars-joint-top" aria-hidden="true" />
    </Show>
  );
}

function BottomRail(props: { chrome: Chrome }) {
  const { t } = useI18n();
  const top = () => {
    beep(4);
    props.chrome.mainRef()?.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <Show when={!props.chrome.hidesNavChrome()}>
      <i class="hz-lcars-joint hz-lcars-joint-bottom hidden lg:block" aria-hidden="true" />
      <div class="hz-lcars-bar hz-lcars-bar-bottom hidden lg:flex">
        <i class="seg" aria-hidden="true" />
        {/* A plain block until there is somewhere to scroll back to. The
            floating button for it hides (./index.css). */}
        <Show when={props.chrome.showScrollTop()} fallback={<i class="seg alt" aria-hidden="true" />}>
          <button type="button" class="hz-lcars-cell hz-lcars-top" onClick={top}>
            <MdOutlineExpand_less size={16} aria-hidden="true" />
            {t("layout.scroll_top")}
          </button>
        </Show>
        <Show when={notifCount() > 0}>
          <a class="hz-lcars-cell" href="/notifications">
            <b>{formatCount(notifCount(), notifyCountLimit())}</b> {t("nav.notifications")}
          </a>
        </Show>
        {/* How far down the page you are: its cells fill as <main> scrolls. */}
        <i class="seg hz-lcars-gauge" aria-hidden="true" />
        <i class="seg cap" aria-hidden="true" />
      </div>
    </Show>
  );
}

export default function Layout(props: ParentProps) {
  useArrivalSound();
  return (
    <AppShell
      left={(chrome) => <Rail chrome={chrome} />}
      aboveMain={(chrome) => <TopRail chrome={chrome} />}
      belowMain={(chrome) => <BottomRail chrome={chrome} />}
    >
      {props.children}
    </AppShell>
  );
}
