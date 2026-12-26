import type Plyr from 'plyr';
import { onCleanup, createEffect } from "solid-js";
import { translate as t } from "../i18n";

const PLYR_OPTIONS: Plyr.Options = {
  controls: [
    'play', 'progress', 'current-time', 'mute', 'volume',
    'captions', 'settings', 'pip', 'download', 'fullscreen',
  ],
  youtube: { noCookie: true, rel: 0, showinfo: 0, iv_load_policy: 3 },
  vimeo: { byline: false, portrait: false, title: false, speed: true },
  resetOnEnd: true,
  tooltips: { controls: false, seek: true },
  iconUrl: import.meta.env.BASE_URL + 'plyr.svg',
  loadSprite: true,
};

// Read when a player is made, in the app's language. ({currentTime} and the
// like are Plyr's own placeholders.)
const plyrText = () => ({
  play: t('ui.media_play'), pause: t('ui.media_pause'), seek: t('ui.media_seek'), seekLabel: t('ui.media_position'),
  played: t('ui.media_played'), buffered: t('ui.media_buffered'), currentTime: t('ui.media_time'), duration: t('ui.media_duration'),
  volume: t('ui.media_volume'), mute: t('ui.media_mute'), unmute: t('ui.media_unmute'),
  captions: t('ui.media_captions'), enableCaptions: t('ui.media_captions_on'), disableCaptions: t('ui.media_captions_off'), disabled: t('ui.media_off'),
  enterFullscreen: t('ui.media_fullscreen'), exitFullscreen: t('ui.media_fullscreen_exit'), pip: t('ui.media_pip'),
  settings: t('nav.settings'), speed: t('ui.media_speed'), normal: t('ui.media_normal'), quality: t('ui.media_quality'),
  menuBack: t('ui.previous'), download: t('ui.download'), frameTitle: t('ui.media_player'),
});

// Chrome ignores the `download` attribute on cross-origin anchors.
// After Plyr creates its download button, intercept clicks: fetch the file as
// a blob and trigger a save via an object URL. Falls back to window.open if
// the server blocks CORS or the fetch fails for any other reason.
function patchDownloadButton(plyrContainer: Element): void {
  const btn = plyrContainer.querySelector<HTMLAnchorElement>('[data-plyr="download"]');
  if (!btn) return;

  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();

    const url = btn.href;
    if (!url) return;

    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new Error(res.statusText);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const filename = new URL(url).pathname.split('/').pop() || 'download';
      const a = Object.assign(document.createElement('a'), {
        href: objUrl,
        download: filename,
        style: 'display:none',
      });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objUrl), 10_000);
    } catch {
      // Server blocks CORS or fetch failed — open in new tab as last resort
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  });
}

// Waveform for audio: drawn on first play (decoding needs the whole file, so
// a feed of audio posts stays cheap until one is played). Any failure — CORS
// on a remote file, an HTML answer, an undecodable format, a file over the
// cap — leaves Plyr's plain progress bar.
// ponytail: decodes in the main thread and re-downloads the file (HTTP cache
// permitting); hub-side precomputed peaks if long audio ever matters.
const WAVEFORM_MAX_BYTES = 20 * 1024 * 1024;
const WAVEFORM_BARS = 160;

async function audioPeaks(url: string, signal: AbortSignal): Promise<number[]> {
  const res = await fetch(url, { signal });
  const type = res.headers.get('content-type') ?? '';
  const len = Number(res.headers.get('content-length') ?? 0);
  if (!res.ok || type.startsWith('text/') || len > WAVEFORM_MAX_BYTES) {
    throw new Error('no waveform');
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength > WAVEFORM_MAX_BYTES) throw new Error('too large');
  const audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf);
  const data = audio.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / WAVEFORM_BARS));
  const peaks: number[] = [];
  for (let i = 0; i < WAVEFORM_BARS; i++) {
    let max = 0;
    for (let j = i * step, end = Math.min(j + step, data.length); j < end; j++) {
      const v = Math.abs(data[j]);
      if (v > max) max = v;
    }
    peaks.push(max);
  }
  const top = Math.max(...peaks) || 1;
  return peaks.map((p) => p / top);
}

function addWaveform(player: Plyr, media: HTMLMediaElement, signal: AbortSignal): void {
  let started = false;
  player.on('play', async () => {
    if (started) return;
    started = true;
    let peaks: number[];
    try {
      peaks = await audioPeaks(media.currentSrc || media.src, signal);
    } catch {
      return;
    }
    const container = media.closest('.plyr');
    const progress = container?.querySelector('.plyr__progress');
    if (signal.aborted || !container || !progress) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'plyr__waveform';
    canvas.setAttribute('aria-hidden', 'true');
    progress.prepend(canvas);
    container.classList.add('plyr--waveform');

    const draw = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(dpr, dpr);
      // Theme tokens, read per draw so a scheme switch repaints correctly.
      const css = getComputedStyle(canvas);
      const played = css.getPropertyValue('--color-accent').trim();
      const rest = css.getPropertyValue('--color-muted').trim();
      const at = media.duration ? media.currentTime / media.duration : 0;
      const bar = w / peaks.length;
      peaks.forEach((p, i) => {
        const bh = Math.max(2, p * h);
        ctx.fillStyle = i / peaks.length < at ? played : rest;
        ctx.globalAlpha = i / peaks.length < at ? 1 : 0.5;
        ctx.fillRect(i * bar, (h - bh) / 2, Math.max(1, bar - 1), bh);
      });
    };
    draw();
    media.addEventListener('timeupdate', draw, { signal });
    media.addEventListener('seeked', draw, { signal });
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    signal.addEventListener('abort', () => ro.disconnect());
  });
}

// One player on one node; returns its dispose.
function initPlayer(PlyrCtor: typeof Plyr, target: HTMLElement): () => void {
  const abort = new AbortController();
  let player: Plyr | null = null;
  try {
    player = new PlyrCtor(target, { ...PLYR_OPTIONS, i18n: plyrText() });
    player.on('error', () => {});
    player.on('ready', () => {
      const container = target.closest('.plyr');
      if (container) patchDownloadButton(container);
    });
    if (target instanceof HTMLAudioElement) addWaveform(player, target, abort.signal);
  } catch (_) {
    player = null;
  }
  return () => {
    abort.abort();
    try { player?.destroy(); } catch (_) {}
  };
}

// Single-element variant for a video/audio node whose ref is known directly
// (e.g. a preview modal), rather than scanning a rendered-body container.
// Returns a dispose function — call it from onCleanup at the ref call site.
export function mountPlyr(el: HTMLMediaElement): () => void {
  let dispose: (() => void) | null = null;
  let disposed = false;

  import('plyr').then(({ default: PlyrCtor }) => {
    if (disposed || !el.isConnected) return;
    dispose = initPlayer(PlyrCtor, el);
  });

  return () => {
    disposed = true;
    dispose?.();
  };
}

export function usePlyr(
  containerRef: () => HTMLElement | undefined,
  body: () => string,
) {
  createEffect(() => [body(), containerRef()] as const, ([, el]) => {
    if (!el) return;
    if (!el.querySelector('video, audio, [data-plyr-provider]')) return;

    // `active` guards against a stale .then() firing after the effect re-runs
    // or the component unmounts before the async import resolves.
    let active = true;
    const disposers: (() => void)[] = [];

    import('plyr').then(({ default: PlyrCtor }) => {
      if (!active || !el.isConnected) return;
      el.querySelectorAll<HTMLElement>('video, audio, [data-plyr-provider]')
        .forEach((t) => disposers.push(initPlayer(PlyrCtor, t)));
    });
    return () => {
      active = false;
      disposers.forEach((d) => d());
    };
  });
}

/** Ref factory: `ref={plyrRef()}` — mounts Plyr, tears it down with the owner
 *  that called it (Solid 2 ref callbacks have none of their own). */
export function plyrRef() {
  let off: (() => void) | undefined;
  onCleanup(() => off?.());
  return (el: HTMLMediaElement) => { off = mountPlyr(el); };
}
