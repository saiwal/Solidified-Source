// Film / episode player on /jellyfin?watch=<id>[&t=<seconds>].
//
// Jellyfin's PlaybackInfo, fed this browser's real codec support, decides
// between direct play (the file as-is) and an HLS transcode; HLS plays
// natively on Safari and through hls.js (its light build, lazy-loaded, only
// here) elsewhere.
// Text subtitles ride along as <track>s; image subtitles (PGS, VobSub), text
// ones the server can't extract, and any audio track but the file's first need
// the server, so picking one restarts the stream at the current position with
// that burned in / selected. `want` holds the picked tracks and is the one
// source of truth: a load reads it, the menus show it.
import { For, Show, createSignal, onCleanup, onSettled, createEffect, untrack } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { useQuery } from "@utsukta/spa-core/lib/query";
import { MdFillReplay, MdFillSkip_next, MdOutlinePhoto_camera, MdOutlineContent_cut } from "solid-icons/md";
import { toast } from "@utsukta/spa-core/store/toast";
import { createSyncSignal } from "@utsukta/spa-core/lib/syncSignal";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
import ClipStrip from "./ClipStrip";
import CaptureDialog from "./CaptureDialog";
import { screenshot, fileStem } from "./capture";
import { Art } from "../ui";
import { useI18n } from "@utsukta/spa-core/i18n";
import {
  getItem, playbackInfo, mediaSegments, withApiKey, directVideoUrl, reportVideo, stopEncoding, nextEpisode, ticksToSeconds, episodes, imageUrl,
  type JellyfinSession, type JfItem, type JfMediaSource, type JfMediaStream, type JfSegment,
} from "../api";
import { pauseForVideo as pauseMusic } from "../store";
import { jfQuery, BackLink, Loading, QueryError } from "../library/common";
import FavoriteButton from "../library/FavoriteButton";
import ShareButton from "../share";
import { setVideoActive } from "./state";
import { chooseTracks, fileAudio, trackPref } from "./tracks";
import { videoPrefs, setVideoPrefs } from "../settings";
import {
  party, partyWants, partyIsActing, partyRequest, attachVideo, videoReloading, videoReloaded,
} from "../syncplay";
import PartyBar from "../party/PartyBar";
import { Motion, fade } from "../anim";
import type Hls from "hls.js/light";
import { Button, IconButton } from "@ui/Button";
import { Select } from "@ui/Field";
import { Switch } from "@ui/Toggle";

interface Loaded {
  playSessionId: string;
  source: JfMediaSource;
  transcoding: boolean;
}

/** Safari's own HLS player. Recent Chrome claims HLS too, but hls.js starts at
 * the right position and tells a lost connection from a bad file. */
const nativeHls = (v: HTMLVideoElement) =>
  !!v.canPlayType("application/vnd.apple.mpegurl") && (typeof MediaSource === "undefined" || navigator.vendor.startsWith("Apple"));

/** Streaming limits offered, in Mbit/s; the server picks a resolution to match. */
const QUALITIES = [20, 8, 4, 1.5];
/** Seconds before the next episode starts by itself. */
const NEXT_DELAY = 8;
/** Tries after a broken stream (about 25s in all), and after one that won't decode. */
const NETWORK_RETRIES = 5;
const MEDIA_RETRIES = 2;
const SKIP_LABEL: Record<string, "jellyfin.skip_intro" | "jellyfin.skip_recap" | "jellyfin.skip_credits"> = {
  Intro: "jellyfin.skip_intro", Recap: "jellyfin.skip_recap", Outro: "jellyfin.skip_credits",
};

/** "S1E2 · Title" for episodes, the plain name otherwise. */
export function videoTitle(i: JfItem): string {
  if (i.Type !== "Episode") return i.Name;
  const se = i.ParentIndexNumber != null && i.IndexNumber != null ? `S${i.ParentIndexNumber}E${i.IndexNumber} · ` : "";
  return `${se}${i.Name}`;
}

export default function VideoPlayer(props: { s: JellyfinSession; id: string; startAt?: number }) {
  const { t } = useI18n();
  const [, setParams] = useSearchParams();
  const item = useQuery(() => ({ queryKey: ["jellyfin", props.s.server, props.s.userId, "item", props.id], queryFn: () => getItem(props.s, props.id), ...jfQuery }));

  // Read once, here: the player is keyed on its item, and effects and timers
  // must not read a conditional prop (see Solid 2 notes)
  const itemId = untrack(() => props.id);
  const startAt = untrack(() => props.startAt);

  let video!: HTMLVideoElement;
  let frame!: HTMLDivElement;
  let heart: HTMLSpanElement | undefined;
  let hls: Hls | null = null;
  const [loaded, setLoaded] = createSignal<Loaded | null>(null);
  const [error, setError] = createSignal(false);
  const [ended, setEnded] = createSignal(false);
  const [next, setNext] = createSignal<JfItem | null>(null);
  /** The picked tracks, as MediaStream.Index; subtitle -1 = off. */
  const [want, setWant] = createSyncSignal<{ audio?: number; subtitle: number }>({ subtitle: -1 });
  let chosen = false;
  let lastSubtitle = -1;
  /** The subtitle burned into the current (or loading) stream. */
  let burning: number | undefined;
  /** The item's own media source, known before the first load. */
  let own: JfMediaSource | undefined;
  const [resumedFrom, setResumedFrom] = createSignal(0);

  let started = false;
  let lastReport = 0;

  const report = (kind: "start" | "progress" | "stop") => {
    const l = loaded();
    if (!l) return;
    reportVideo(props.s, kind, {
      itemId: props.id, mediaSourceId: l.source.Id, playSessionId: l.playSessionId,
      seconds: video?.currentTime ?? 0, paused: video?.paused ?? true, transcoding: l.transcoding,
      audioIndex: want().audio, subtitleIndex: want().subtitle,
    });
    lastReport = Date.now();
  };

  /** End the current stream: report it stopped and free the transcoder. */
  const teardown = () => {
    const l = loaded();
    if (l && started) report("stop");
    if (l?.transcoding) void stopEncoding(props.s, l.playSessionId);
    hls?.destroy();
    hls = null;
    started = false;
  };

  /** In a watch party, for this item: the group decides play/pause/seek. */
  const partyHere = () => !!party() && partyWants(props.id);
  /**
   * Native-control events count as the *user's* only once a load has settled —
   * hls.js seeks to its start position on its own, and that must not become a
   * Seek request to the whole party.
   */
  let userEvents = false;

  // Each load supersedes the ones before it: `seq` is how a slower one notices.
  let seq = 0;
  /** What the running load is heading for; the element itself is at 0 meanwhile. */
  let inflight: { at: number; autoplay: boolean } | null = null;
  const position = () => inflight?.at ?? video.currentTime;

  // Removing a <video> pauses it, and that "pause" lands after unmount: it
  // must not pause the whole party for everyone when this viewer leaves.
  onCleanup(() => { userEvents = false; seq++; clearTimeout(retryTimer); stopCountdown(); });

  const streams = (type: string) => loaded()?.source.MediaStreams.filter((m) => m.Type === type) ?? [];
  const textSubs = () => streams("Subtitle").filter((m) => m.IsTextSubtitleStream && m.DeliveryUrl);
  const audioTracks = () => streams("Audio");
  const label = (m: JfMediaStream) => m.DisplayTitle || [m.Language, m.Codec].filter(Boolean).join(" · ") || `#${m.Index}`;

  const stream = (idx: number) => (loaded()?.source ?? own)?.MediaStreams.find((m) => m.Index === idx);
  /** Whether showing this subtitle takes the transcoder. DeliveryUrl is only known once loaded. */
  const needsBurn = (idx: number) => {
    const m = stream(idx);
    return !!m && !(m.IsTextSubtitleStream && (m.DeliveryUrl || !loaded()));
  };

  let retries = 0;
  let lastFailure = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Direct play failed to decode: ask for a transcode from then on. */
  let noDirect = false;
  /** The element fetches the stream itself (no hls.js, which reports its own
   * errors): only then are its error events ours to handle. */
  let direct = false;

  /** The stream broke: start it again where it was, a few times. False = gave up. */
  const recover = (max = NETWORK_RETRIES): boolean => {
    if (Date.now() - lastFailure > 60_000) retries = 0;
    lastFailure = Date.now();
    if (retries >= max) { setError(true); return false; }
    retries++;
    const at = position(), autoplay = inflight?.autoplay ?? !video.paused;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void reload(at, autoplay), Math.min(2 ** (retries - 1), 10) * 1000);
    return true;
  };

  /**
   * Load the stream at `at` with the wanted tracks; `autoplay` false leaves it
   * paused. Resolves once it can play — false when another load took over.
   */
  const load = async (at: number, autoplay = true): Promise<boolean> => {
    const mine = ++seq;
    const stale = () => mine !== seq;
    clearTimeout(retryTimer);
    stopCountdown();
    userEvents = false;
    inflight = { at, autoplay };
    direct = false;
    untrack(teardown);
    setError(false);
    setEnded(false);
    try {
      const it = untrack(() => item.data) ?? await getItem(props.s, props.id);
      if (stale()) return false;
      own = it.MediaSources?.find((m) => m.Id === it.Id) ?? it.MediaSources?.[0];
      if (!chosen && own) {
        chosen = true;
        setWant(chooseTracks(own, untrack(videoPrefs)));
        lastSubtitle = untrack(want).subtitle;
      }
      const audioIndex = untrack(want).audio;
      const ask = async (subtitle: number, burn: boolean) => {
        burning = burn ? subtitle : undefined;
        const pi = await playbackInfo(props.s, props.id, {
          mediaSourceId: own?.Id, audioIndex, subtitleIndex: burning, maxBitrate: untrack(videoPrefs).maxBitrate,
          // A browser can't switch audio tracks inside a file, and can't draw
          // image subtitles: both need the server's transcoder.
          forceTranscode: burn || noDirect || (!!own && audioIndex !== undefined && audioIndex !== fileAudio(own)),
        });
        return { id: pi.PlaySessionId, source: pi.MediaSources.find((m) => m.Id === own?.Id) ?? pi.MediaSources[0] };
      };
      const first = untrack(want).subtitle;
      let { id, source } = await ask(first, untrack(() => needsBurn(first)));
      if (stale()) return false;
      // A text subtitle the server won't hand over as a file: burn it in after all
      const sub = untrack(want).subtitle;
      if (burning === undefined && source?.MediaStreams.some((m) => m.Index === sub && m.Type === "Subtitle" && !m.DeliveryUrl)) {
        ({ id, source } = await ask(sub, true));
        if (stale()) return false;
      }
      const transcoding = !source?.SupportsDirectPlay;
      if (!source || (transcoding && !source.TranscodingUrl)) { setError(true); return true; }
      setLoaded({ playSessionId: id, source, transcoding });
      pauseMusic();

      const url = transcoding ? withApiKey(props.s, source.TranscodingUrl!) : directVideoUrl(props.s, props.id, source, id);
      if (transcoding && !nativeHls(video)) {
        // The light build: no in-stream subtitles, alternate audio or DRM — we
        // use <track> for subtitles and the server for audio-track switching
        const { default: HlsCtor } = await import("hls.js/light");
        if (stale()) return false;
        if (!HlsCtor.isSupported()) { setError(true); return true; }
        hls = new HlsCtor({ startPosition: at });
        hls.on(HlsCtor.Events.ERROR, (_e, d) => { if (d.fatal && !stale()) recover(d.type === HlsCtor.ErrorTypes.MEDIA_ERROR ? MEDIA_RETRIES : undefined); });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        direct = true;
        video.src = url;
        if (at) video.addEventListener("loadedmetadata", () => { if (!stale()) video.currentTime = at; }, { once: true });
      }
      if (autoplay) video.play().catch(() => undefined); // autoplay refusal — native controls take over
      await new Promise<void>((res) => {
        const done = () => { video.removeEventListener("canplay", done); res(); };
        video.addEventListener("canplay", done);
        setTimeout(done, 15_000);
      });
    } catch {
      if (stale()) return false;
      return !recover();
    }
    if (stale()) return false;
    if (video.readyState) inflight = null; // else keep where to resume from
    setTimeout(() => { if (!stale()) userEvents = true; }, 500);
    return true;
  };

  /** Restart the stream in place (another track, quality…); in a party, hold the group meanwhile. */
  const reload = async (at = position(), autoplay = inflight?.autoplay ?? !video.paused): Promise<void> => {
    if (!untrack(partyHere)) return void (await load(at, autoplay));
    videoReloading();
    if (await load(at, false)) videoReloaded();
  };

  // The <track> elements, matched by data-index: video.textTracks may also
  // hold in-band tracks.
  const trackEls = () => Array.from(video.querySelectorAll("track"));
  const applySubtitle = () => {
    const idx = untrack(want).subtitle;
    for (const el of trackEls()) {
      const on = Number(el.dataset.index) === idx;
      el.track.mode = on ? "showing" : "disabled";
      // A failed file is never fetched again by itself, nor for the same URL
      if (on && el.readyState === HTMLTrackElement.ERROR) {
        const u = new URL(el.src);
        u.searchParams.set("retry", String(Date.now()));
        el.src = u.toString();
      }
    }
  };

  const pickSubtitle = (idx: number) => {
    const m = stream(idx);
    setVideoPrefs({ subtitle: m ? trackPref(m) : "off" });
    if (m) lastSubtitle = idx;
    setWant((w) => ({ ...w, subtitle: idx }));
    // Into or out of a burned-in subtitle needs a fresh stream
    if (needsBurn(idx) || burning !== undefined) void reload();
  };
  const toggleSubtitle = () => {
    const all = streams("Subtitle");
    const on = lastSubtitle >= 0 ? lastSubtitle : (all.find((m) => m.IsTextSubtitleStream) ?? all[0])?.Index ?? -1;
    pickSubtitle(want().subtitle >= 0 ? -1 : on);
  };
  const pickAudio = (idx: number) => {
    const m = stream(idx);
    if (m) setVideoPrefs({ audio: trackPref(m) });
    setWant((w) => ({ ...w, audio: idx }));
    void reload();
  };

  // Intro / recap / credits marks
  let segments: JfSegment[] = [];
  const [segment, setSegment] = createSignal<JfSegment | null>(null);
  const skipSegment = () => {
    const g = segment();
    if (g) video.currentTime = Math.min(ticksToSeconds(g.EndTicks), video.duration || Infinity);
  };

  // Next episode by itself, after a countdown that can be called off
  const [countdown, setCountdown] = createSignal(0);
  let countTimer: ReturnType<typeof setInterval> | undefined;
  function stopCountdown() {
    clearInterval(countTimer);
    setCountdown(0);
  }
  const startCountdown = () => {
    let left = NEXT_DELAY;
    stopCountdown();
    setCountdown(left);
    countTimer = setInterval(() => {
      setCountdown(--left);
      if (left <= 0) { stopCountdown(); goNext(); }
    }, 1000);
  };

  onSettled(() => {
    setVideoActive(true);
    video.addEventListener("playing", () => {
      if (!started) { started = true; report("start"); }
      setEnded(false); // replayed from the controls
      stopCountdown();
    });
    video.addEventListener("pause", () => { if (started) report("progress"); });
    video.addEventListener("timeupdate", () => {
      if (started && Date.now() - lastReport > 10_000) report("progress");
      const now = video.currentTime;
      setSegment(segments.find((g) => now >= ticksToSeconds(g.StartTicks) && now < ticksToSeconds(g.EndTicks) - 1) ?? null);
    });
    video.addEventListener("error", (e) => {
      if (e.target !== video) {
        // A <track> (its error doesn't bubble, hence the capture): say so, and
        // show "off", so that picking it again tries again
        if (Number((e.target as HTMLElement).dataset.index) !== want().subtitle) return;
        toast.error(t("jellyfin.subtitle_failed"));
        setWant((w) => ({ ...w, subtitle: -1 }));
      } else if (direct) {
        const undecodable = !loaded()?.transcoding && (video.error?.code ?? 0) >= MediaError.MEDIA_ERR_DECODE;
        if (undecodable) noDirect = true;
        recover(undecodable ? MEDIA_RETRIES : undefined);
      }
    }, true);
    // The browser's own captions menu, and its habit of turning a track on by
    // itself: follow the first, undo the second.
    video.textTracks.addEventListener("change", () => {
      const on = trackEls().filter((el) => el.track.mode === "showing").map((el) => Number(el.dataset.index));
      const idx = want().subtitle;
      if (on.length === 1 ? on[0] === idx : !on.length && (idx < 0 || burning !== undefined)) return;
      if (!userEvents || on.length > 1) applySubtitle();
      else pickSubtitle(on[0] ?? -1);
    });
    // In a party the native controls ask the group instead of acting: undo the
    // local play/pause, request it, and act when the server says so.
    let reverting = false;
    const userAct = () => partyHere() && userEvents && !partyIsActing() && !reverting;
    video.addEventListener("play", () => {
      if (!userAct()) return;
      reverting = true;
      video.pause();
      setTimeout(() => { reverting = false; }, 300);
      partyRequest.unpause();
    });
    video.addEventListener("pause", () => {
      if (userAct() && !video.ended) partyRequest.pause();
    });
    video.addEventListener("seeking", () => {
      if (userAct()) partyRequest.seek(video.currentTime);
    });

    video.addEventListener("ended", () => {
      // A party's queue is just this episode: move the whole party on ourselves
      if (partyHere()) { if (next()) goNext(); return; }
      setEnded(true);
      if (next() && videoPrefs().autoNext) startCountdown();
    });
    return attachVideo({ itemId, el: () => video, load: async (at) => { await load(at, false); } });
  });

  // An episode's successor, looked up as soon as it opens — so "Next episode"
  // is available throughout, not only once it has ended.
  createEffect(() => {
    const it = item.data;
    return it?.Type === "Episode" && it.SeriesId ? [it.SeriesId, it.Id] as const : null;
  }, (ep) => {
    if (ep) nextEpisode(props.s, ep[0], ep[1]).then(setNext).catch(() => undefined);
  });

  createEffect(() => item.data?.Id, (id) => {
    if (id) void mediaSegments(props.s, id).then((g) => { segments = g.filter((x) => SKIP_LABEL[x.Type]); });
  });

  const goNext = () => {
    const n = next();
    if (!n) return;
    if (partyHere()) partyRequest.newQueue([n.Id], 0, 0);
    else setParams({ watch: n.Id, t: undefined });
  };

  // Start once the item is known: ?t= wins, else resume from Jellyfin's saved
  // position unless it's near the end (finished — start over).
  let kicked = false;
  createEffect(() => item.data, (it) => {
    if (!it || kicked) return;
    kicked = true;
    if (untrack(() => partyWants(itemId))) return; // the party loads it, at the group's position
    let at = startAt ?? ticksToSeconds(it.UserData?.PlaybackPositionTicks);
    const runtime = ticksToSeconds(it.RunTimeTicks);
    if (runtime && at > runtime * 0.95) at = 0;
    setResumedFrom(at);
    void load(at);
  });

  // A microtask, so that the <track>s of a new stream are in place
  createEffect(() => [want().subtitle, textSubs()] as const, () => { queueMicrotask(applySubtitle); });

  onCleanup(() => {
    teardown();
    setVideoActive(false);
  });

  const audioValue = () => String(want().audio ?? audioTracks()[0]?.Index ?? "");

  // The music player's keys, for the video (that one stands down meanwhile)
  const seekBy = (d: number) => { video.currentTime = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + d)); };
  const volumeBy = (d: number) => { video.muted = false; video.volume = Math.max(0, Math.min(1, video.volume + d)); };
  useShortcuts("player", () =>
    !loaded()
      ? {}
      : {
          "player.toggle": () => { if (video.paused) void video.play().catch(() => undefined); else video.pause(); },
          "player.back": () => { seekBy(-10); },
          "player.forward": () => { seekBy(10); },
          "player.mute": () => { video.muted = !video.muted; },
          "player.volume_up": () => { volumeBy(0.1); },
          "player.volume_down": () => { volumeBy(-0.1); },
          "player.fav": () => { heart?.querySelector("button")?.click(); },
          // The frame, not the <video>, so the buttons over the picture stay
          "player.fullscreen": () => { void (document.fullscreenElement ? document.exitFullscreen() : frame.requestFullscreen()).catch(() => undefined); },
          ...(next() ? { "player.next": () => { goNext(); } } : {}),
          ...(streams("Subtitle").length ? { "player.subtitles": () => { toggleSubtitle(); } } : {}),
          ...(segment() ? { "player.skip_segment": () => { skipSegment(); } } : {}),
        },
  );

  // The season this episode belongs to, as a strip beneath the player
  const season = useQuery(() => ({
    queryKey: ["jellyfin", props.s.server, props.s.userId, "episodes", item.data?.SeriesId, item.data?.SeasonId],
    queryFn: ({ queryKey }) => episodes(untrack(() => props.s), queryKey[4] as string, queryKey[5] as string),
    enabled: !!item.data?.SeriesId && !!item.data?.SeasonId,
    ...jfQuery,
  }));

  // Screenshot & clip
  const [clipping, setClipping] = createSignal(false);
  const [captured, setCaptured] = createSignal<File | null>(null);
  const shoot = async () => {
    try {
      setCaptured(await screenshot(video, true, fileStem(item.data?.Name ?? "screenshot", video.currentTime)));
    } catch {
      toast.error(t("jellyfin.screenshot_failed"));
    }
  };

  const partyMedia = () => ({ ids: [props.id], index: 0, startSec: video?.currentTime ?? 0 });
  const partyTitle = () => (item.data ? videoTitle(item.data) : "");

  return (
    <div class="space-y-6">
      <BackLink />
      <div class={`grid gap-8 ${party() ? "lg:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}>
        <div class="space-y-6 min-w-0">
          <div ref={frame} class="relative rounded-2xl overflow-hidden bg-black shadow-2xl fullscreen:rounded-none">
            <video ref={video} controls preload="auto" playsinline crossorigin="anonymous" data-jf-video class="w-full aspect-video bg-black in-[:fullscreen]:h-full">
              {/* Keyed by index: a reload brings new objects for the same tracks,
                  and re-made elements would lose their mode and their file */}
              <For each={textSubs()} keyed={(m) => m.Index}>
                {(m) => <track kind="subtitles" data-index={m().Index} src={withApiKey(props.s, m().DeliveryUrl!)} srclang={m().Language ?? ""} label={label(m())} />}
              </For>
            </video>
            <Show when={!ended() && segment()}>
              {(g) => (
                <Button class="absolute right-4 bottom-20" onClick={skipSegment}>
                  <MdFillSkip_next size={20} /> {t(SKIP_LABEL[g().Type])}
                </Button>
              )}
            </Show>
            <Show when={ended() && next()}>
              {(n) => (
                <Motion.div {...fade} class="absolute inset-0 flex flex-wrap content-center items-center justify-center gap-3 p-4 bg-black/60 backdrop-blur-sm">
                  <Button class="max-w-full" onClick={goNext}>
                    <MdFillSkip_next size={20} class="shrink-0" />
                    <span class="truncate">{t("jellyfin.next_episode", { name: videoTitle(n()) })}</span>
                    <Show when={countdown()}><span class="tabular-nums">({countdown()})</span></Show>
                  </Button>
                  <Show when={countdown()}>
                    <Button variant="ghost" class="text-white" onClick={stopCountdown}>{t("jellyfin.cancel")}</Button>
                  </Show>
                </Motion.div>
              )}
            </Show>
          </div>

          <Show when={error()}>
            <div class="flex flex-wrap items-center gap-3">
              <p class="text-sm text-danger-txt">{t("jellyfin.err_video")}</p>
              <Button variant="ghost" onClick={() => { retries = 0; void reload(position(), true); }}>{t("jellyfin.try_again")}</Button>
            </div>
          </Show>

          <Show when={!item.isError} fallback={<QueryError error={item.error} />}>
            <Show when={item.data} fallback={<Loading kind="rows" />}>
              {(it) => (
                <div class="flex flex-wrap items-start justify-between gap-4">
                  <div class="min-w-0 space-y-1">
                    <Show when={it().SeriesName}><p class="text-sm text-muted">{it().SeriesName}</p></Show>
                    <h2 class="text-xl font-bold text-txt break-words">{videoTitle(it())}</h2>
                    <Show when={it().Type === "Movie" && it().ProductionYear}><p class="text-sm text-muted">{it().ProductionYear}</p></Show>
                  </div>
                  <div class="flex items-center">
                    <span ref={heart}><FavoriteButton s={props.s} item={it()} size={20} /></span>
                    <ShareButton session={props.s} item={it()} icon />
                  </div>
                </div>
              )}
            </Show>
          </Show>

          <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Show when={next()}>
              {(n) => (
                <Button class="max-w-full" onClick={goNext} title={videoTitle(n())}>
                  <MdFillSkip_next size={20} class="shrink-0" />
                  <span class="truncate">{t("jellyfin.next_episode", { name: videoTitle(n()) })}</span>
                </Button>
              )}
            </Show>
            <Show when={streams("Subtitle").length}>
              <label class="flex items-center gap-2 text-sm text-muted">
                {t("jellyfin.subtitles")}
                <Select
                  class="max-w-44"
                  value={String(want().subtitle)}
                  onChange={(e) => pickSubtitle(Number(e.currentTarget.value))}
                >
                  <option value="-1">{t("jellyfin.off")}</option>
                  <For each={streams("Subtitle")} keyed={(m) => m.Index}>
                    {(m) => <option value={String(m().Index)}>{label(m())}{m().IsTextSubtitleStream && m().DeliveryUrl ? "" : ` (${t("jellyfin.burned_in")})`}</option>}
                  </For>
                </Select>
              </label>
            </Show>
            <Show when={audioTracks().length > 1}>
              <label class="flex items-center gap-2 text-sm text-muted">
                {t("jellyfin.audio_track")}
                <Select
                  class="max-w-44"
                  value={audioValue()}
                  onChange={(e) => pickAudio(Number(e.currentTarget.value))}
                >
                  <For each={audioTracks()} keyed={(m) => m.Index}>{(m) => <option value={String(m().Index)}>{label(m())}</option>}</For>
                </Select>
              </label>
            </Show>
            <Show when={loaded()}>
              <label class="flex items-center gap-2 text-sm text-muted">
                {t("jellyfin.quality")}
                <Select
                  class="max-w-44"
                  value={String(videoPrefs().maxBitrate ?? "")}
                  onChange={(e) => { setVideoPrefs({ maxBitrate: Number(e.currentTarget.value) || undefined }); void reload(); }}
                >
                  <option value="">{t("jellyfin.quality_max")}</option>
                  <For each={QUALITIES}>{(q) => <option value={String(q * 1_000_000)}>{t("jellyfin.quality_mbps", { n: q })}</option>}</For>
                </Select>
              </label>
            </Show>
            <Show when={item.data?.Type === "Episode"}>
              <label class="flex items-center gap-2 text-sm text-muted">
                {t("jellyfin.autoplay_next")}
                <Switch checked={videoPrefs().autoNext} onChange={(v) => { setVideoPrefs({ autoNext: v }); if (!v) stopCountdown(); }} />
              </label>
            </Show>
            <Show when={resumedFrom() > 0}>
              <Button variant="ghost" onClick={() => {
                setResumedFrom(0);
                if (partyHere()) partyRequest.seek(0);
                else void load(0);
              }}>
                <MdFillReplay size={18} /> {t("jellyfin.start_over")}
              </Button>
            </Show>
            <PartyBar mode="start" s={props.s} kind="video" title={partyTitle()} media={partyMedia} />
            <span class="flex items-center">
              <IconButton label={t("jellyfin.screenshot")} disabled={!loaded()} onClick={() => void shoot()}>
                <MdOutlinePhoto_camera size={20} />
              </IconButton>
              <IconButton
                label={t("jellyfin.clip")}
                pressed={clipping()}
                disabled={!loaded()}
                onClick={() => setClipping(!clipping())}
              >
                <MdOutlineContent_cut size={20} />
              </IconButton>
            </span>
            <Show when={loaded()}>
              {(l) => <span class="ml-auto text-xs text-muted/70">{l().transcoding ? t("jellyfin.transcoding") : t("jellyfin.direct_play")}</span>}
            </Show>
          </div>

          <Show when={clipping()}>
            <ClipStrip s={props.s} item={item.data} video={() => video} audioIndex={want().audio}
              inParty={partyHere()} onClose={() => setClipping(false)}
              onDone={(f) => { setClipping(false); setCaptured(f); }} />
          </Show>
          <Show when={captured()} keyed>
            {(f) => <CaptureDialog file={f} item={item.data} onClose={() => setCaptured(null)} />}
          </Show>

          <Show when={item.data?.Overview}>
            <p class="max-w-prose text-sm leading-relaxed text-muted whitespace-pre-line">{item.data!.Overview}</p>
          </Show>

          <Show when={(season.data?.Items.length ?? 0) > 1}>
            <section class="space-y-3">
              <h3 class="text-sm font-semibold text-txt">{item.data?.SeasonName ?? t("jellyfin.episodes")}</h3>
              <div class="flex gap-4 overflow-x-auto pb-2 snap-x [scrollbar-width:thin]">
                <For each={season.data!.Items}>
                  {(ep) => {
                    const here = () => ep.Id === props.id;
                    return (
                      <button type="button" disabled={here()} aria-current={here() ? "true" : undefined}
                        onClick={() => partyHere() ? partyRequest.newQueue([ep.Id], 0, 0) : setParams({ watch: ep.Id, t: undefined })}
                        class="group w-48 shrink-0 snap-start text-left">
                        <div class={`rounded-xl transition ${here() ? "ring-2 ring-accent ring-offset-2 ring-offset-base" : ""}`}>
                          <Art src={imageUrl(props.s, ep, 300)} class="w-full aspect-video" />
                        </div>
                        <p class={`mt-2 text-sm truncate transition-colors ${here() ? "text-accent-txt" : "text-txt group-hover:text-accent-txt"}`}>{videoTitle(ep)}</p>
                      </button>
                    );
                  }}
                </For>
              </div>
            </section>
          </Show>
        </div>

        {/* A running party sits beside the picture on a wide screen, so the chat
            is in view while watching; below it on a phone. */}
        <Show when={party()}>
          <aside class="lg:sticky lg:top-4 self-start">
            <PartyBar mode="panel" s={props.s} kind="video" title={partyTitle()} media={partyMedia} />
          </aside>
        </Show>
      </div>
    </div>
  );
}
