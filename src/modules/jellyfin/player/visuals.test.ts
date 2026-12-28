// node --experimental-strip-types src/modules/jellyfin/player/visuals.test.ts
import assert from "node:assert/strict";
import { BANDS, VISUALS, createListener, rainbow, shades, type Frame } from "./visuals.ts";

const frame = (cols: number, rows: number): Frame => ({
  cols, rows, px: new Uint8ClampedArray(cols * rows * 4), palette: rainbow(), t: 0, dt: 1 / 60,
  bands: new Float32Array(BANDS), level: 0, energy: 0, bass: 0, beat: 0,
  text: { w: 8, h: rows, a: new Uint8Array(8 * rows).fill(255) },
});

// Every visual draws at every size, loud or silent, and never writes a NaN
for (const [id, make] of Object.entries(VISUALS)) {
  for (const [c, r] of [[1, 1], [7, 90], [96, 54]]) {
    for (const loud of [0, 1]) {
      const f = frame(c, r), draw = make();
      f.bands.fill(loud); f.level = f.energy = f.bass = f.beat = loud;
      let seen = false;
      for (let i = 0; i < 300; i++) { f.t += f.dt; f.px.fill(0); draw(f); seen ||= f.px.some((v) => v > 40); }
      if (c > 1) assert(seen, `${id} ${c}×${r} loud=${loud}: stays dark`);
      for (const v of [f.level, f.bass, f.beat]) assert(Number.isFinite(v));
    }
  }
}

// A kick every half second is heard as beats; never more than 3 flashes a second
const run = (kick: (s: number) => boolean) => {
  const f = frame(4, 4), hear = createListener(23.4), bins = new Uint8Array(1024);
  let beats = 0;
  for (let i = 0; i < 600; i++) {
    const on = kick(i / 60);
    bins.fill(60); bins.fill(on ? 240 : 80, 0, 12);
    hear(bins, f);
    if (f.beat === 1) beats++;
    assert(f.bands.every((b) => b >= 0 && b <= 1), "bands stay in 0..1");
  }
  return beats;
};
const steady = run((s) => s % 0.5 < 0.1);
assert(steady >= 17 && steady <= 21, `20 kicks, heard ${steady}`);
assert(run((s) => s % 0.1 < 0.05) <= 30, "capped at three a second");
assert(run(() => false) <= 2, "a flat tone has no beat");

// Turning the volume down doesn't flatten the picture
const f = frame(4, 4), hear = createListener(23.4);
for (let i = 0; i < 1800; i++) hear(new Uint8Array(1024).fill(90), f);
assert(Math.max(...f.bands) > 0.95, "quiet music is scaled up");

// A black accent still lights the LEDs
assert(Math.max(...shades([0, 0, 0])) === 255);
assert.deepEqual([...rainbow().slice(0, 3)], [255, 0, 0]);
console.log("visuals ok");
