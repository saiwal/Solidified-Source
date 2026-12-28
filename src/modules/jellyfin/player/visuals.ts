// The visualizer's pictures: each draws one frame onto a small grid of LEDs
// from what the music is doing. No DOM here — Visualizer.tsx turns the grid
// into dots on a canvas; visuals.test.ts runs them all in node.

export const BANDS = 64;

/** A line of text as an alpha mask, as tall as the grid. */
export interface TextMask { w: number; h: number; a: Uint8Array }

export interface Frame {
  cols: number;
  rows: number;
  /** RGBA, one pixel per LED; cleared to "off" before each draw. */
  px: Uint8ClampedArray;
  /** 256 RGB colours around the hue circle: a rainbow, or shades of the theme's accent. */
  palette: Uint8Array;
  /** Seconds the picture has run, and since the last frame. */
  t: number;
  dt: number;
  /** Loudness per band, low to high, 0..1. */
  bands: Float32Array;
  level: number;
  /** Loudness over the last second or so. Whatever fills the wall follows this, not `level` or `beat`: a whole screen pulsing is a flashing light. */
  energy: number;
  bass: number;
  /** 1 on a beat, fading to 0. */
  beat: number;
  text: TextMask;
}

type Draw = (f: Frame) => void;

/** Light the LED at x,y: hue 0..1 (wraps), brightness 0..1, `white` 0..1 washes it out. Adds to what's lit. */
function lit(f: Frame, x: number, y: number, hue: number, v: number, white = 0): void {
  x = Math.floor(x); y = Math.floor(y);
  if (v <= 0 || x < 0 || y < 0 || x >= f.cols || y >= f.rows) return;
  const c = (((hue % 1) + 1) % 1 * 256 | 0) * 3, i = (y * f.cols + x) * 4;
  for (let k = 0; k < 3; k++) {
    const p = f.palette[c + k];
    f.px[i + k] += (p + (255 - p) * white) * v;
  }
}

/** Loudness at 0..1 across the spectrum, between bands. */
function band(f: Frame, at: number): number {
  const p = Math.max(0, Math.min(1, at)) * (BANDS - 1), i = p | 0;
  return f.bands[i] + ((f.bands[i + 1] ?? f.bands[i]) - f.bands[i]) * (p - i);
}

/** Spectrum bars with peaks that hang, then fall. */
function bars(): Draw {
  const peaks: number[] = [], W = 3; // columns per bar
  return (f) => {
    const n = Math.ceil(f.cols / W);
    for (let b = 0; b < n; b++) {
      const at = b / Math.max(1, n - 1), h = band(f, at) * (f.rows - 1);
      peaks[b] = Math.max(h, (peaks[b] ?? 0) - f.dt * f.rows * 0.25);
      for (let x = b * W; x < b * W + W; x++) {
        for (let y = 0; y < f.rows; y++) lit(f, x, f.rows - 1 - y, at * 0.85, y <= h ? 0.9 + f.beat * 0.1 : 0.1);
        lit(f, x, f.rows - 2 - peaks[b], 0, 1, 1);
      }
    }
  };
}

/** Falling drops with tails: louder is faster and brighter, each column on its own band. */
function rain(): Draw {
  type Drop = { y: number; speed: number; tail: number };
  const drops: Drop[] = [];
  const fresh = (rows: number, y: number): Drop => ({ y, speed: 0.25 + Math.random() * 0.55, tail: rows * (0.12 + Math.random() * 0.3) });
  return (f) => {
    for (let x = 0; x < f.cols; x++) {
      const d = (drops[x] ??= fresh(f.rows, Math.random() * f.rows * 2 - f.rows));
      const loud = band(f, x / f.cols);
      d.y += d.speed * f.rows * f.dt * (0.35 + f.level + f.beat * 0.8);
      if (d.y - d.tail > f.rows) drops[x] = fresh(f.rows, -Math.random() * f.rows * 0.6);
      const hue = 0.83 + 0.12 * Math.sin(x * 0.13 + f.t * 0.2);
      for (let k = 0; k < d.tail; k++) {
        lit(f, x, Math.floor(d.y) - k, hue, (1 - k / d.tail) ** 2 * (0.3 + loud * 0.9), k < 1 ? 0.8 : 0);
      }
    }
  };
}

/** The track's title running across dim spectrum bars. */
function text(): Draw {
  let x = NaN;
  return (f) => {
    if (Number.isNaN(x)) x = f.cols * 0.6;
    x -= f.dt * f.cols * 0.22;
    if (x < -f.text.w) x = f.cols;
    for (let c = 0; c < f.cols; c++) {
      const h = band(f, c / f.cols) * f.rows, hue = c / f.cols;
      for (let y = 0; y < f.rows; y++) lit(f, c, f.rows - 1 - y, hue, y <= h ? 0.28 : 0.07);
      const tx = Math.floor(c - x);
      if (tx < 0 || tx >= f.text.w) continue;
      for (let y = 0; y < f.text.h; y++) {
        const a = f.text.a[y * f.text.w + tx] / 255;
        if (a > 0.3) lit(f, c, y, hue + f.t * 0.05, a, 0.25 + f.beat * 0.6);
      }
    }
  };
}

/** Beams from the middle, each as long as its band is loud. */
function rays(): Draw {
  const N = 24;
  let turn = 0;
  return (f) => {
    turn += f.dt * (0.02 + f.bass * 0.06);
    const cx = (f.cols - 1) / 2, cy = (f.rows - 1) / 2, far = Math.hypot(cx, cy);
    for (let y = 0; y < f.rows; y++) {
      for (let x = 0; x < f.cols; x++) {
        const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy) / far;
        const a = (Math.atan2(dy, dx) / (2 * Math.PI) + turn + 1) % 1;
        const ray = Math.floor(a * N), off = Math.abs(a * N - ray - 0.5) * 2;
        // Up and down the spectrum four times round, so the bass isn't all on one side
        const loud = band(f, 1 - Math.abs(1 - ((8 * ray) / N) % 2));
        const len = 0.3 + loud * 0.85;
        if (off < 0.5 && r < len) lit(f, x, y, ray / N, (1 - r / len) ** 0.6 * (0.35 + loud * 0.75), 0.15);
        lit(f, x, y, a, Math.max(0, 1 - r / (0.12 + f.bass * 0.2)) * (0.4 + f.beat * 0.6), 0.8);
      }
    }
  };
}

/** Turning double helices side by side; each rung glows with a band. */
function helix(): Draw {
  let turn = 0;
  return (f) => {
    turn += f.dt * (0.9 + f.bass * 2.2);
    const n = Math.max(1, Math.round(f.cols / 22)), w = f.cols / n;
    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5) * w, amp = w * (0.26 + f.bass * 0.12);
      for (let y = 0; y < f.rows; y++) {
        const p = y * 0.2 + turn + i * 1.3, s = Math.sin(p) * amp, depth = Math.cos(p);
        if (y % 4 === 0) {
          const loud = band(f, y / f.rows), half = Math.abs(s);
          // A base pair: one half warm, the other cool
          for (let x = Math.ceil(-half); x <= half; x++) lit(f, cx + x, y, x * s < 0 ? 0.08 : 0.62, 0.12 + loud * 0.8);
        }
        for (const side of [1, -1]) {
          const near = (side * depth + 1) / 2; // the strand in front is brighter
          const v = 0.25 + near * 0.75;
          lit(f, cx + side * s, y, 0.93 + i * 0.07, v, near * 0.35 + f.beat * 0.3);
          lit(f, cx + side * s + 1, y, 0.93 + i * 0.07, v * 0.6);
        }
      }
    }
  };
}

/** Every LED with its place around the middle: x, y and distance r, 1 = half the shorter side. */
function each(f: Frame, draw: (px: number, py: number, x: number, y: number, r: number) => void): void {
  const cx = (f.cols - 1) / 2, cy = (f.rows - 1) / 2, half = Math.max(1, Math.min(cx, cy));
  for (let py = 0; py < f.rows; py++) {
    const y = (py - cy) / half;
    for (let px = 0; px < f.cols; px++) { const x = (px - cx) / half; draw(px, py, x, y, Math.sqrt(x * x + y * y)); }
  }
}

const wave = (v: number) => 0.5 + 0.5 * Math.cos(v); // 0..1

/** Oil on water: slow waves of colour with dark seams between them. */
function plasma(): Draw {
  let flow = 0;
  return (f) => {
    flow += f.dt * (0.3 + f.energy * 1.6);
    const sx = Math.sin(flow * 0.41), sy = Math.cos(flow * 0.33), light = 0.55 + f.energy * 0.9;
    each(f, (px, py, x, y) => {
      const p = Math.sin(x * 2.1 + flow) + Math.sin(y * 2.7 - flow * 1.3) + Math.sin((x + y) * 1.9 + flow * 0.7)
        + Math.sin(Math.hypot(x - sx, y - sy) * 4.2 - flow * 1.8);
      lit(f, px, py, p * 0.16 + flow * 0.06, wave(p * 3.4) ** 1.5 * light);
    });
  };
}

/** Falling down a rainbow spiral; bass speeds it up, each ring glows with a band. */
function tunnel(): Draw {
  let travel = 0;
  return (f) => {
    travel += f.dt * (0.25 + f.bass * 0.9);
    const twist = Math.sin(f.t * 0.15) * 1.6;
    each(f, (px, py, x, y, r) => {
      const deep = -Math.log(r + 0.03), a = Math.atan2(y, x) + deep * twist, z = deep * 1.4 + travel;
      const loud = band(f, Math.abs(((z * 0.3) % 1) * 2 - 1));
      const v = wave(a * 5 + z * 4) * wave(z * 6.3) ** 0.7;
      lit(f, px, py, z * 0.22 + a / (2 * Math.PI), v * (0.7 + loud * 0.9) * Math.min(1, r * 4), loud * 0.15);
    });
  };
}

/** A flower of mirrors folding in and out; low notes in the middle, high ones at the rim. */
function kaleido(): Draw {
  const FOLDS = 8;
  let flow = 0;
  return (f) => {
    flow += f.dt * (0.35 + f.energy * 1.4);
    const zoom = 5 + 1.5 * Math.sin(flow * 0.3);
    each(f, (px, py, x, y, r) => {
      const a = ((Math.atan2(y, x) + flow * 0.12) / (2 * Math.PI) + 2) * FOLDS;
      const fold = Math.abs((a % 1) - 0.5) * (2 * Math.PI / FOLDS), u = r * Math.cos(fold) * zoom, v = r * Math.sin(fold) * zoom;
      const p = Math.sin(u + flow * 1.1) + Math.sin(v * 2.3 - flow * 0.9) + Math.sin((u - v) * 1.4 + flow * 0.6);
      lit(f, px, py, p * 0.17 + r * 0.25 - flow * 0.08, wave(p * 2.6) * (0.4 + band(f, r * 0.55) * 0.75), Math.max(0, p - 2) * 0.5);
    });
  };
}

/** Pairs of comets chasing each other round, each as bright as its band. */
function comets(): Draw {
  const N = 14, TAIL = 34;
  let turn = 0;
  return (f) => {
    turn += f.dt * (0.7 + f.bass * 1.8);
    const cx = (f.cols - 1) / 2, cy = (f.rows - 1) / 2, size = Math.max(1.2, Math.min(cx, cy) * 0.15);
    for (let i = 0; i < N; i++) {
      const loud = band(f, i / N), mate = (i % 2) * Math.PI, pair = i >> 1;
      for (let k = TAIL; k >= 0; k--) {
        const p = turn * (1 + pair * 0.13) - k * 0.045 + mate + pair * 1.3;
        const reach = 0.45 + 0.42 * Math.sin(p * 0.37 + pair);
        const x = cx + Math.cos(p) * cx * reach, y = cy + Math.sin(p) * cy * reach;
        const fade = 1 - k / (TAIL + 1), rad = size * (0.35 + 0.65 * fade);
        for (let yy = Math.ceil(y - rad); yy <= y + rad; yy++) {
          for (let xx = Math.ceil(x - rad); xx <= x + rad; xx++) {
            const d = Math.hypot(xx - x, yy - y) / rad;
            if (d < 1) lit(f, xx, yy, i / N + k * 0.006 + f.t * 0.03, (1 - d * d) * fade ** 2 * (0.4 + loud * 0.6), k ? 0 : 0.6);
          }
        }
      }
    }
  };
}

/** Every beat drops a stone; the rings cross and mix. */
function ripples(): Draw {
  type Ring = { x: number; y: number; hue: number; age: number };
  let rings: Ring[] = [], quiet = 9, hue = Math.random();
  return (f) => {
    quiet += f.dt;
    if ((f.beat === 1 && quiet > 0.3) || quiet > 1.6) {
      quiet = 0;
      hue += 0.27;
      rings.push({ x: (Math.random() * 1.6 - 0.8) * Math.max(1, f.cols / f.rows), y: (Math.random() * 1.6 - 0.8) * Math.max(1, f.rows / f.cols), hue, age: 0 });
    }
    for (const g of rings) g.age += f.dt * (0.55 + f.energy * 0.6);
    rings = rings.filter((g) => g.age < 2.6).slice(-7);
    each(f, (px, py, x, y) => {
      for (const g of rings) {
        const dx = x - g.x, dy = y - g.y;
        const behind = g.age * 1.3 - Math.sqrt(dx * dx + dy * dy); // how long ago the front passed here
        if (behind < 0 || behind > 2.2) continue;
        lit(f, px, py, g.hue + behind * 0.45, wave(behind * 13) * (1 - behind / 2.2) ** 1.5 * (1 - g.age / 2.6) * 1.5, behind < 0.05 ? 0.4 : 0);
      }
    });
  };
}

/** Slow blobs that melt into each other, ringed like a contour map; each swells with a band. */
function lava(): Draw {
  const N = 7;
  let flow = 0;
  const blobs = Array.from({ length: N }, () => ({ x: 0, y: 0, r: 0 }));
  return (f) => {
    flow += f.dt * (0.25 + f.energy * 0.9);
    const wx = Math.max(1, f.cols / f.rows), wy = Math.max(1, f.rows / f.cols);
    blobs.forEach((b, i) => {
      b.x = Math.sin(flow * (0.5 + i * 0.09) + i * 2.1) * 0.8 * wx;
      b.y = Math.cos(flow * (0.63 + i * 0.07) + i * 1.3) * 0.8 * wy;
      b.r += (0.26 + band(f, i / N) * 0.22 - b.r) * Math.min(1, f.dt * 6);
    });
    each(f, (px, py, x, y) => {
      let s = 0;
      for (const b of blobs) s += (b.r * b.r) / ((x - b.x) ** 2 + (y - b.y) ** 2 + 0.01);
      const h = Math.log(s + 0.05);
      lit(f, px, py, h * 0.28 - flow * 0.12, wave(h * 5.5 - flow * 2) ** 1.3 * Math.min(1, 0.25 + s * 0.6), Math.max(0, h - 1.6) * 0.4);
    });
  };
}

/**
 * A woven sheet on springs over eight wandering wells, one per octave: each
 * pulls the threads as hard as its octave is loud, and dyes what it pulls.
 */
function fabric(): Draw {
  const WELLS = 8, GAP = 5, STEP = 0.6; // LEDs between threads, and between points along one
  let n = 0, shape = 0, home = new Float32Array(), at = new Float32Array(), speed = new Float32Array();
  const weave = (f: Frame) => {
    const pts: number[] = [];
    const over = 2 * GAP; // past the edges, so they never pull into view
    for (let x = GAP / 2 - over; x < f.cols + over; x += GAP) for (let y = -over; y < f.rows + over; y += STEP) pts.push(x, y);
    for (let y = GAP / 2 - over; y < f.rows + over; y += GAP) for (let x = -over; x < f.cols + over; x += STEP) pts.push(x, y);
    home = Float32Array.from(pts);
    at = home.slice();
    speed = new Float32Array(pts.length);
    n = pts.length;
    shape = f.cols * f.rows;
  };
  const wells = Array.from({ length: WELLS }, () => ({ x: 0, y: 0, pull: 0 }));
  return (f) => {
    if (shape !== f.cols * f.rows) weave(f);
    const size = Math.min(f.cols, f.rows), soft = (size * 0.13) ** 2, dt = Math.min(f.dt, 1 / 30);
    wells.forEach((w, i) => {
      const p = f.t * (0.16 + i * 0.017) + i * 2.4;
      w.x = f.cols * (0.5 + 0.44 * Math.sin(p * 1.3 + i));
      w.y = f.rows * (0.5 + 0.42 * Math.cos(p));
      w.pull = (0.12 + band(f, (i + 0.5) / WELLS)) * size ** 4 * 0.03;
    });
    for (let i = 0; i < n; i += 2) {
      let ax = (home[i] - at[i]) * 26, ay = (home[i + 1] - at[i + 1]) * 26, sum = 1e-6, hue = 0;
      for (let k = 0; k < WELLS; k++) {
        const w = wells[k], dx = w.x - at[i], dy = w.y - at[i + 1], near = dx * dx + dy * dy + soft, g = w.pull / (near * near);
        ax += dx * g; ay += dy * g;
        sum += g; hue += g * k;
      }
      speed[i] = (speed[i] + ax * dt) * (1 - 2.6 * dt);
      speed[i + 1] = (speed[i + 1] + ay * dt) * (1 - 2.6 * dt);
      const x = (at[i] += speed[i] * dt), y = (at[i + 1] += speed[i + 1] * dt);
      const sx = x - home[i], sy = y - home[i + 1], stretch = Math.sqrt(sx * sx + sy * sy) / size;
      const h = (hue / sum / WELLS) * 0.95 + f.t * 0.02, v = 0.42 + stretch * 3.2;
      // Shared between the four LEDs around it, or the threads would crawl
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      lit(f, x0, y0, h, v * (1 - fx) * (1 - fy));
      lit(f, x0 + 1, y0, h, v * fx * (1 - fy));
      lit(f, x0, y0 + 1, h, v * (1 - fx) * fy);
      lit(f, x0 + 1, y0 + 1, h, v * fx * fy);
    }
  };
}

/** A visual keeps its own state (drops, peaks): call it once per showing. */
export const VISUALS = { bars, rain, text, rays, helix, plasma, tunnel, kaleido, comets, ripples, lava, fabric } satisfies Record<string, () => Draw>;
export type VisualId = keyof typeof VISUALS;

/** About how many LEDs the wall has, whatever its size: dots, not a picture. Thin threads need more. */
export const leds = (id: VisualId): number => (id === "fabric" ? 14_400 : 4800);

// ── What the music is doing ───────────────────────────────────────────────────

const MIN_HZ = 40, MAX_HZ = 14_000;

/**
 * Turns the analyser's bins (0..255) into a frame's bands, level, bass and beat.
 * Bands are spaced like pitch, not like FFT bins, and scaled to the loudest of
 * the last seconds: the analyser sits behind the volume control, so a quiet
 * player would otherwise draw a quiet picture.
 */
export function createListener(binHz: number) {
  let peak = 0.3, avg = 0, since = 1;
  return (bins: Uint8Array, f: Frame): void => {
    let top = 0;
    for (let i = 0; i < BANDS; i++) {
      const at = Math.min(bins.length - 2, (MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / (BANDS - 1))) / binHz), b = at | 0;
      // Treble carries less energy; lift it so the right side isn't always flat
      const v = ((bins[b] + (bins[b + 1] - bins[b]) * (at - b)) / 255) * (0.8 + (0.6 * i) / BANDS);
      top = Math.max(top, v);
      f.bands[i] = v;
    }
    peak = Math.max(top, 0.3, peak * Math.exp(-f.dt / 8));
    let sum = 0, low = 0;
    for (let i = 0; i < BANDS; i++) {
      const v = (f.bands[i] = Math.min(1, f.bands[i] / peak) ** 1.8);
      sum += v;
      if (i < BANDS / 6) low += v / (BANDS / 6);
    }
    f.level = sum / BANDS;
    f.energy += (f.level - f.energy) * (1 - Math.exp(-f.dt / 0.8));
    f.bass = Math.min(1, low);
    since += f.dt;
    // At most ~2.5 beats a second: more flashes than three can trigger seizures
    if (f.bass > avg * 1.12 + 0.04 && since > 0.4) { f.beat = 1; since = 0; }
    else f.beat *= Math.exp(-f.dt * 5);
    avg += (f.bass - avg) * (1 - Math.exp(-f.dt / 0.4));
  };
}

// ── Colours ───────────────────────────────────────────────────────────────────

/** The hue circle, at full strength. */
export function rainbow(): Uint8Array {
  const p = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    for (let k = 0; k < 3; k++) {
      const h = (i / 256 + [0, 2 / 3, 1 / 3][k]) % 1;
      p[i * 3 + k] = 255 * Math.max(0, Math.min(1, Math.abs(h * 6 - 3) - 1));
    }
  }
  return p;
}

/** One colour, from deep to pale and back, so hues still tell parts apart. */
export function shades(rgb: ArrayLike<number>): Uint8Array {
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  // On a dark screen a dark accent would be invisible: raise it to full light
  const c = [0, 1, 2].map((k) => (max ? (rgb[k] * 255) / max : 255));
  const p = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const w = 0.5 + 0.5 * Math.cos((i / 256) * 2 * Math.PI); // 1 deep … 0 pale
    for (let k = 0; k < 3; k++) p[i * 3 + k] = c[k] * (1 - 0.5 * w) + (255 - c[k]) * 0.3 * (1 - w);
  }
  return p;
}
