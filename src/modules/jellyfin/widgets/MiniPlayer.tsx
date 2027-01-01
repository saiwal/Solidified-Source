// Loaded only once Jellyfin is enabled — see NowPlayingWidget.tsx.
// The sidebar player: what plays (opens the full player over the page you're
// on), where it is (drag to seek), and the transport between the heart and the
// queue. Shows local playback, or — when nothing plays here — what another of
// the user's devices is playing, controlled remotely, with "Play here" in the
// queue's place. Renders nothing when neither. Always mounted, so the full
// player's dialog lives here too.
import { Loading, Show, createSignal, lazy, onCleanup, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { useNavigate } from "@solidjs/router";
import { toast } from "@utsukta/spa-core/store/toast";
import {
  MdFillPlay_arrow, MdFillPause, MdFillSkip_next, MdFillSkip_previous, MdFillGroups, MdFillQueue_music, MdOutlinePhonelink,
} from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { imageUrl, ticksToSeconds, type JellyfinSession, type JfItem } from "../api";
import {
  currentSession, sessionFor, current, hasNext, playing, loading, position, displayDuration, toggle, next, prev, seek, syncFromHub,
} from "../store";
import { remotePlaying, remotePosition, remoteCommand, remoteSeek, transferHere, useRemotePolling } from "../remote";
import { Art, fmtTime } from "../ui";
import FavoriteButton from "../library/FavoriteButton";
import { Button, IconButton } from "@ui/Button";
import { WidgetShell } from "@ui/WidgetShell";
import { Motion, slideUp } from "../anim";
import { fullOpen, openPlayer } from "../chrome/player-ui";
// Imported here, in the always-mounted widget, so a reload rejoins its party
import { party, setPartyNavigator } from "../syncplay";
import { usePartyNotices } from "../party/PartyBar";
import { usePresence } from "../presence";
import { reminderDue } from "../settings";
import { usePlayerShortcuts } from "../player/keys";

const FullPlayer = lazy(() => import("../player/FullPlayer"));

/** Once a day at the chosen hour, offer the day's listening recap. */
function useRecapReminder() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const check = () => {
    if (reminderDue()) toast.info(t("jellyfin.reminder_toast"), 15_000, () => navigate("/jellyfin?recap=day"));
  };
  check();
  const timer = setInterval(check, 10 * 60_000);
  onCleanup(() => clearInterval(timer));
}

export default function MiniPlayer() {
  const { t } = useI18n();
  usePlayerShortcuts();
  // One-shot setup: these read the store/reminder signals once to start
  // timers and sessions, not to render — untracked on purpose.
  untrack(() => {
    useRemotePolling();
    usePresence();
    useRecapReminder();
    usePartyNotices();
    // Sign this browser in to servers stored on the hub (once per page load)
    void syncFromHub();
  });
  const navigate = useNavigate();
  setPartyNavigator((path) => navigate(path));
  onCleanup(() => setPartyNavigator(null));
  const remote = () => (current() ? null : remotePlaying()[0] ?? null);
  const watch = (id: string, at: number) => navigate(`/jellyfin?watch=${encodeURIComponent(id)}&t=${at}`);

  return (
    <>
    <Show when={fullOpen()}><Loading><FullPlayer /></Loading></Show>
    <Show
      when={current()}
      fallback={
        <Show when={remote()}>
          {(r) => (
            <Row
              s={sessionFor(r().srv)}
              item={r().item!}
              device={r().device}
              playing={!r().paused}
              loading={false}
              controllable={r().controllable}
              position={remotePosition(r())}
              duration={ticksToSeconds(r().item!.RunTimeTicks)}
              hasNext
              onSeek={(sec) => void remoteSeek(r(), sec)}
              onTransfer={() => transferHere(r(), watch).catch(() => toast.error(t("jellyfin.err_load")))}
              onToggle={() => void remoteCommand(r(), "PlayPause")}
              onPrev={() => void remoteCommand(r(), "PreviousTrack")}
              onNext={() => void remoteCommand(r(), "NextTrack")}
            />
          )}
        </Show>
      }
    >
      {(track) => (
        <Row
          s={currentSession()}
          item={track()}
          playing={playing()}
          loading={loading()}
          controllable
          position={position()}
          duration={displayDuration()}
          hasNext={hasNext()}
          onSeek={seek}
          onToggle={toggle}
          onPrev={prev}
          onNext={next}
        />
      )}
    </Show>
    </>
  );
}

function Row(props: {
  s: JellyfinSession | null;
  item: JfItem;
  /** Playing on this other device; absent = here. Here, a click opens the full
   *  player; on another device it goes to /jellyfin. Fixed per use. */
  device?: string;
  playing: boolean;
  loading: boolean;
  /** false = a remote session that can't take commands: show, don't control. */
  controllable: boolean;
  position: number;
  duration: number;
  hasNext: boolean;
  onSeek: (sec: number) => void;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  /** Take the other device's playback over. */
  onTransfer?: () => void;
}) {
  const { t } = useI18n();
  const opener = untrack(() => props.device === undefined
    ? { component: "button", type: "button", onClick: () => openPlayer() } as const
    : { component: "a", href: "/jellyfin" } as const);
  const hidden = () => (props.device === undefined && fullOpen() ? "opacity-0" : ""); // the full player is up in front
  const by = () => props.item.Artists?.join(", ") || props.item.AlbumArtist || props.item.SeriesName;
  // While the knob is dragged it leads; the seek happens once, on release
  const [drag, setDrag] = createSignal<number | null>(null);
  const at = () => Math.min(drag() ?? props.position, props.duration);

  return (
    <Motion.div {...slideUp} data-playing={props.playing ? "" : undefined} class={`hz-np hz-np-mini ${hidden()}`}>
      <WidgetShell>
        <Dynamic {...opener} title={t("jellyfin.open_player")} class="hz-np-art group flex w-full items-center gap-3 px-(--ws-px) pt-3 text-left">
          <Art src={props.s ? imageUrl(props.s, props.item, 160) : null} class="w-16 h-16" />
          <span class="min-w-0 flex-1">
            <span class="flex items-start gap-1 text-sm font-semibold leading-snug text-txt">
              <Show when={party()}>
                <span title={t("jellyfin.party_badge", { name: party()!.name })} class="shrink-0 mt-0.5 text-accent-txt"><MdFillGroups size={14} /></span>
              </Show>
              <span class="hz-np-title line-clamp-2 break-words group-hover:text-accent-txt transition-colors">{props.item.Name}</span>
            </span>
            <Show when={by()}>
              <span class="block text-xs text-muted truncate">{by()}</span>
            </Show>
            {/* The last line says where it plays, or else what it's from */}
            <Show when={props.device} fallback={
              <Show when={props.item.Album && props.item.Album !== props.item.Name}>
                <span class="block text-xs text-muted truncate">{props.item.Album}</span>
              </Show>
            }>
              <span class="block text-xs text-accent-txt truncate">{t("jellyfin.on_device", { device: props.device! })}</span>
            </Show>
          </span>
        </Dynamic>

        <Show when={props.duration}>
          <div class="hz-np-time flex items-center gap-2 px-(--ws-px) pt-3 text-xs text-muted tabular-nums">
            <span>{fmtTime(at())}</span>
            {/* A plain bar, with the real slider lying invisibly over it, half a
                thumb longer at each end so the knob sits under the pointer */}
            <div class="hz-np-track group relative h-1 flex-1 rounded-full bg-txt/15 has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-accent">
              <div class="hz-np-progress h-full rounded-full bg-accent" style={{ width: `${(at() / props.duration) * 100}%` }} />
              <Show when={props.controllable}>
                <span class="hz-np-knob absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent opacity-0 transition-opacity group-hover:opacity-100 group-has-focus-visible:opacity-100"
                  style={{ left: `${(at() / props.duration) * 100}%` }} aria-hidden="true" />
                <input type="range" min="0" max={props.duration} step="1" value={at()}
                  aria-label={t("jellyfin.seek")} aria-valuetext={fmtTime(at())}
                  onInput={(e) => { setDrag(Number(e.currentTarget.value)); }}
                  onChange={(e) => { props.onSeek(Number(e.currentTarget.value)); setDrag(null); }}
                  class="absolute -left-2 -top-2.5 h-6 w-[calc(100%+1rem)] cursor-pointer opacity-0" />
              </Show>
            </div>
            <span>{fmtTime(props.duration)}</span>
          </div>
        </Show>

        {/* Side columns of equal width keep the play button on the middle line */}
        <div class="hz-np-keys grid grid-cols-[1fr_auto_1fr] items-center px-(--ws-px) pt-1.5 pb-3">
          <span class="hz-np-fav -ml-1.5 flex justify-self-start">
            {/* A remote session doesn't say whether its track is a favourite */}
            <Show when={props.device === undefined && props.s}>
              {(s) => <FavoriteButton s={s()} item={props.item} size={20} />}
            </Show>
          </span>
          <div class="flex items-center gap-2">
            <Show when={props.controllable}>
              <IconButton label={t("jellyfin.previous")} size="sm" class="hz-np-ctl hz-np-prev" onClick={() => props.onPrev()}>
                <MdFillSkip_previous size={22} />
              </IconButton>
              <Button
                title={props.playing ? t("jellyfin.pause") : t("jellyfin.play")}
                aria-label={props.playing ? t("jellyfin.pause") : t("jellyfin.play")}
                class={`hz-np-ctl hz-np-toggle w-10 px-0! ${props.loading ? "animate-pulse" : ""}`}
                onClick={() => props.onToggle()}
              >
                <Show when={props.playing} fallback={<MdFillPlay_arrow size={24} />}>
                  <MdFillPause size={24} />
                </Show>
              </Button>
              <IconButton label={t("jellyfin.next")} size="sm" class="hz-np-ctl hz-np-next" disabled={!props.hasNext} onClick={() => props.onNext()}>
                <MdFillSkip_next size={22} />
              </IconButton>
            </Show>
          </div>
          <span class="-mr-1.5 flex justify-self-end">
            <Show when={props.device} fallback={
              <IconButton label={t("jellyfin.tab_queue")} size="sm" class="hz-np-ctl hz-np-queue" onClick={() => openPlayer("queue")}>
                <MdFillQueue_music size={20} />
              </IconButton>
            }>
              <IconButton label={t("jellyfin.transfer_here_title", { device: props.device! })} size="sm" class="hz-np-ctl hz-np-here" onClick={() => props.onTransfer?.()}>
                <MdOutlinePhonelink size={20} />
              </IconButton>
            </Show>
          </span>
        </div>
      </WidgetShell>
    </Motion.div>
  );
}
