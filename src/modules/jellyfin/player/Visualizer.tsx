// The full player's Visualizer tab: an LED wall drawn from the music, with a
// picker and full screen. Mounting it is what routes the <audio> element
// through Web Audio (see analyser() in the store). The pictures themselves are
// in visuals.ts. Moves only while playing; rAF already stops in a hidden tab.
import { For, Show, createEffect, createSignal, onSettled, untrack } from "solid-js";
import { MdFillFullscreen, MdFillFullscreen_exit, MdOutlinePalette } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Chip } from "@ui/Chip";
import { IconButton } from "@ui/Button";
import { analyser, current, playing } from "../store";
import { BANDS, VISUALS, createListener, leds, rainbow, shades, type Frame, type TextMask, type VisualId } from "./visuals";

const IDS = Object.keys(VISUALS) as VisualId[];

// The picture and its colours — per browser.
const KEY = "hz-jellyfin-visualizer";
const saved = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { return {}; }
})();
const [visual, setVisual] = createSignal<VisualId>(IDS.includes(saved.id) ? saved.id : "bars");
const [themed, setThemed] = createSignal(saved.themed === true);
const save = (id: VisualId, own: boolean) => {
  setVisual(id);
  setThemed(own);
  try { localStorage.setItem(KEY, JSON.stringify({ id, themed: own })); } catch { /* this page load only */ }
};

const IDLE_MS = 2500;
const onIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The theme's accent as RGB, whatever notation it's written in. */
function accentRgb(el: Element): ArrayLike<number> {
  const g = new OffscreenCanvas(1, 1).getContext("2d")!;
  g.fillStyle = getComputedStyle(el).getPropertyValue("--color-accent").trim();
  g.fillRect(0, 0, 1, 1);
  return g.getImageData(0, 0, 1, 1).data;
}

/** The title drawn small enough for the wall; the browser's fonts cover any script. */
function textMask(text: string, cols: number, rows: number, font: string): TextMask {
  const g = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
  const css = `bold ${Math.max(8, Math.round(Math.min(rows * 0.5, cols * 0.28)))}px ${font}`;
  g.font = css;
  const w = Math.min(4000, Math.ceil(g.measureText(text).width) + 2);
  g.canvas.width = w; // resets the context
  g.canvas.height = rows;
  g.font = css;
  g.textBaseline = "middle";
  g.fillText(text, 1, rows / 2);
  const d = g.getImageData(0, 0, w, rows).data;
  return { w, h: rows, a: Uint8Array.from({ length: w * rows }, (_, i) => d[i * 4 + 3]) };
}

export default function Visualizer() {
  const { t } = useI18n();
  let wall!: HTMLDivElement, screen!: HTMLDivElement, canvas!: HTMLCanvasElement;
  const node = analyser();
  const bins = new Uint8Array(node.frequencyBinCount);
  const listen = createListener(node.context.sampleRate / node.fftSize);

  // One picture pixel per LED, enlarged and covered with a sheet of round holes
  const grid = new OffscreenCanvas(1, 1), gridCtx = grid.getContext("2d")!;
  let image: ImageData | null = null, holes: CanvasPattern | null = null;
  const f: Frame = {
    cols: 0, rows: 0, px: new Uint8ClampedArray(), palette: rainbow(), t: 0, dt: 0,
    bands: new Float32Array(BANDS), level: 0, energy: 0, bass: 0, beat: 0, text: { w: 0, h: 0, a: new Uint8Array() },
  };
  let draw = VISUALS[untrack(visual)]();

  const paint = (dt: number) => {
    if (!image || !holes) return;
    f.dt = Math.min(dt, 0.1) * (reducedMotion ? 0.3 : 1);
    f.t += f.dt;
    if (dt) { node.getByteFrequencyData(bins); listen(bins, f); }
    if (reducedMotion) f.beat = 0;
    for (let i = 0; i < f.px.length; i += 4) { f.px[i] = f.px[i + 1] = 16; f.px[i + 2] = 20; f.px[i + 3] = 255; }
    draw(f);
    gridCtx.putImageData(image, 0, 0);
    const g = canvas.getContext("2d")!, { width: w, height: h } = canvas;
    g.imageSmoothingEnabled = false;
    g.drawImage(grid, 0, 0, w, h);
    g.fillStyle = holes;
    g.fillRect(0, 0, w, h);
    // Light spilling from the dots over the sheet between them
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = 0.3;
    g.imageSmoothingEnabled = true;
    g.drawImage(grid, 0, 0, w, h);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
  };

  const title = () => [current()?.Name, current()?.Artists?.join(", ") || current()?.AlbumArtist].filter(Boolean).join("  •  ");
  const retitle = (text: string) => { if (f.rows) f.text = textMask(text, f.cols, f.rows, getComputedStyle(wall).fontFamily); };

  const fit = () => {
    const dpr = devicePixelRatio || 1, w = screen.clientWidth * dpr, h = screen.clientHeight * dpr;
    if (!w || !h) return;
    const cell = Math.max(4, Math.round(Math.sqrt((w * h) / leds(untrack(visual)))));
    f.cols = Math.max(1, Math.floor(w / cell));
    f.rows = Math.max(1, Math.floor(h / cell));
    canvas.width = f.cols * cell;
    canvas.height = f.rows * cell;
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;
    grid.width = f.cols;
    grid.height = f.rows;
    image = gridCtx.createImageData(f.cols, f.rows);
    f.px = image.data;
    const tile = new OffscreenCanvas(cell, cell), g = tile.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, cell, cell);
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.arc(cell / 2, cell / 2, cell * 0.4, 0, 2 * Math.PI);
    g.fill();
    holes = canvas.getContext("2d")!.createPattern(tile, "repeat");
    retitle(untrack(title));
    draw = VISUALS[untrack(visual)]();
    paint(0);
  };

  createEffect(title, (text) => { retitle(text); });
  createEffect(visual, () => { fit(); }, { defer: true });
  createEffect(themed, (own) => { f.palette = own ? shades(accentRgb(wall)) : rainbow(); paint(0); });
  createEffect(playing, (on) => {
    if (!on) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      paint(Math.max(0, now - last) / 1000);
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  });

  // Full screen: the controls lie over the picture and go away with the pointer
  const [full, setFull] = createSignal(false);
  const [awake, setAwake] = createSignal(true);
  let idle: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    setAwake(true);
    clearTimeout(idle);
    idle = setTimeout(() => setAwake(false), IDLE_MS);
  };
  const toggleFull = () => {
    void (document.fullscreenElement ? document.exitFullscreen() : wall.requestFullscreen()).catch(() => undefined);
  };

  // A projector or TV shouldn't go dark mid-song. The browser drops the lock
  // when the tab is hidden, so take it again on the way back.
  createEffect(() => full() && playing(), (on) => {
    if (!on || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined, over = false;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((l) => { if (over) void l.release(); else lock = l; }).catch(() => undefined);
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release();
    };
  });

  onSettled(() => {
    const sizes = new ResizeObserver(fit);
    sizes.observe(screen);
    const onFull = () => { setFull(document.fullscreenElement === wall); wake(); };
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      sizes.disconnect();
      document.removeEventListener("fullscreenchange", onFull);
      clearTimeout(idle);
    };
  });

  const hidden = () => full() && !awake();
  return (
    <div ref={wall} onPointerMove={wake} onPointerDown={wake} onKeyDown={wake}
      class={`hz-np-viz relative flex flex-col gap-3 ${full() ? "h-full bg-black" : "h-[60vh] lg:h-[calc(86vh-10rem)]"} ${hidden() ? "cursor-none" : ""}`}>
      <div ref={screen} onDblClick={toggleFull}
        class={`flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black ${full() ? "" : "rounded-2xl"}`}>
        <canvas ref={canvas} class="block shrink-0" role="img" aria-label={t("jellyfin.visualizer")} />
      </div>
      <div class={`flex flex-wrap items-center gap-1.5 ${full()
        ? `absolute bottom-4 left-1/2 -translate-x-1/2 w-max max-w-[calc(100vw-2rem)] justify-center p-2 rounded-2xl bg-surface shadow-xl transition-opacity duration-300 motion-reduce:transition-none has-[:focus-visible]:opacity-100 ${hidden() ? "opacity-0 pointer-events-none" : ""}`
        : "shrink-0"}`}>
        <For each={IDS}>
          {(id) => <Chip selected={visual() === id} onClick={() => save(id, themed())}>{t(`jellyfin.viz_${id}`)}</Chip>}
        </For>
        <span class="ml-auto flex items-center">
          <IconButton label={t("jellyfin.viz_themed")} class="hz-np-ctl" pressed={themed()} onClick={() => save(visual(), !themed())}>
            <MdOutlinePalette size={20} />
          </IconButton>
          {/* iPhones can't put a page element on the full screen */}
          <Show when={document.fullscreenEnabled}>
            <IconButton label={t(full() ? "ui.media_fullscreen_exit" : "ui.media_fullscreen")} class="hz-np-ctl" onClick={toggleFull}>
              <Show when={full()} fallback={<MdFillFullscreen size={22} />}><MdFillFullscreen_exit size={22} /></Show>
            </IconButton>
          </Show>
        </span>
      </div>
      <Show when={onIOS}><p class="shrink-0 text-xs text-muted">{t("jellyfin.viz_ios")}</p></Show>
    </div>
  );
}
