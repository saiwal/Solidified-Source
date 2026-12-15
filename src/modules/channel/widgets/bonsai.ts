// ASCII bonsai for the channel.bonsai widget, in the style of cbonsai
// (branch walkers that draw strokes, leaves as wandering clusters, a pot
// with feet). Own implementation, not a port: cbonsai is GPL-3.0.
//
// Pure and deterministic: the channel's nick seeds the shape, posts over the
// year decide how big it grows, posts over the last 30 days how full its
// foliage is, and the calendar season which leaves it wears. It never dies,
// a quiet month just leaves it bare.

export type Kind = "wood" | "leaf" | "bloom" | "pot" | " ";
export type Season = "spring" | "summer" | "autumn" | "winter";
export interface Run { kind: Kind; text: string }

const W = 44;
const H = 22;

const GLYPHS: Record<Season, string[]> = {
  spring: ["&", "'", "."],
  summer: ["&", "&", "@"],
  autumn: ["%", "&", ","],
  winter: [".", "'"],
};
const DENSITY: Record<Season, number> = { spring: 1, summer: 1, autumn: 0.8, winter: 0.35 };

// ponytail: northern-hemisphere months; flip by 6 if a southern hub asks.
export function seasonOf(month: number): Season {
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  if (month >= 8 && month <= 10) return "autumn";
  return "winter";
}

// FNV-1a hash of the seed into mulberry32.
function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), h | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Weighted pick: [[value, weight], …].
function pick(r: () => number, table: [number, number][]): number {
  let v = r() * table.reduce((s, [, w]) => s + w, 0);
  for (const [val, w] of table) if ((v -= w) < 0) return val;
  return table[table.length - 1][0];
}

type Type = "trunk" | "left" | "right";
interface Branch { x: number; y: number; type: Type; life: number; total: number; age: number; cool: number }
interface LeafSeed { x: number; y: number; wide: boolean; seed: number }

function step(r: () => number, b: Branch): [number, number] {
  if (b.type === "trunk") {
    if (b.age <= 1 || b.life < 3) return [pick(r, [[-1, 1], [0, 1], [1, 1]]), 0];
    // Young trunk climbs slowly and sways wide: a thick, gnarled base.
    if (b.age < b.total * 0.3) return [pick(r, [[-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1]]), b.age % 3 === 0 ? -1 : 0];
    return [pick(r, [[-1, 2], [0, 3], [1, 2]]), r() < 0.6 ? -1 : 0];
  }
  const s = b.type === "left" ? -1 : 1;
  return [s * pick(r, [[2, 1], [1, 4], [0, 3], [-1, 1]]), pick(r, [[-1, 3], [0, 6], [1, 1]])];
}

function stroke(b: Branch, dx: number, dy: number): string {
  if (b.type === "trunk") return dy === 0 ? "/~" : dx < 0 ? "\\|" : dx > 0 ? "|/" : "/|\\";
  if (b.type === "left") return dy > 0 ? "\\" : dy === 0 ? "\\_" : dx < 0 ? "\\|" : "/|";
  return dy > 0 ? "/" : dy === 0 ? "_/" : dx > 0 ? "|/" : "/|";
}

export function growBonsai(
  seed: string,
  yearPosts: number,
  recentPosts: number,
  recentDays: number,
  season: Season,
): Run[][] {
  const grid = Array.from({ length: H }, () =>
    Array.from({ length: W }, () => ({ ch: " ", kind: " " as Kind })),
  );
  const put = (x: number, y: number, s: string, kind: Kind) => {
    if (y < 0 || y >= H) return;
    for (let i = 0; i < s.length; i++) {
      const c = grid[y][x + i];
      if (!c || (kind !== "wood" && c.kind !== " ")) continue; // leaves never cover wood
      c.ch = s[i];
      c.kind = kind;
    }
  };

  // 1. Structure: trunk and shoots walk round-robin; dying ends drop leaf seeds.
  const r = rng(seed);
  const growth = Math.min(6, Math.round(Math.log2(1 + yearPosts) * 0.6)); // 1→1, 10→2, 100→4, 1000→6
  const life = 8 + growth * 4; // 8..32, cbonsai's default is 32
  const base = Math.floor(W / 2);
  const branches: Branch[] = [{ x: base, y: H - 1, type: "trunk", life, total: life, age: 0, cool: 3 }];
  const leaves: LeafSeed[] = [];
  let side = r() < 0.5 ? -1 : 1;
  for (let i = 0; branches.length; ) {
    const b = branches[i];
    if (b.life-- <= 0) {
      branches.splice(i, 1);
      if (i >= branches.length) i = 0;
      continue;
    }
    b.age++;
    b.cool--;
    let [dx, dy] = step(r, b);
    if (dy > 0 && b.y > H - 5) dy = 0; // shoots don't droop into the pot
    b.x += dx;
    b.y += dy;
    put(b.x, b.y, stroke(b, dx, dy), "wood");

    if (b.life < 5) leaves.push({ x: b.x, y: b.y, wide: b.type === "trunk", seed: r() });
    else if (b.type !== "trunk" && r() < 0.12) leaves.push({ x: b.x, y: b.y, wide: false, seed: r() });
    else if (b.type === "trunk" && b.cool <= 0 && b.age > b.total * 0.2 && r() < 0.35) {
      side = -side;
      const l = Math.min(14, Math.floor(b.life * 0.6) + Math.floor(r() * 3)); // ponytail: cap keeps shoots inside 44 cols
      branches.push({ x: b.x, y: b.y, type: side < 0 ? "left" : "right", life: l, total: l, age: 0, cool: 0 });
      b.cool = 3;
    }
    i = (i + 1) % branches.length;
  }

  // 2. Foliage: each seed sends a walker scattering leaves. A walker has its
  // own rng, so more recent posts only make walks longer, never move them.
  const foliage = Math.min(1, recentPosts / 10) * DENSITY[season];
  const steps = Math.round(foliage * 9);
  const bloom = season === "winter" ? 0 : Math.min(0.3, recentDays / 60);
  const glyphs = GLYPHS[season];
  for (const l of leaves) {
    const lr = rng(String(l.seed));
    let { x, y } = l;
    for (let s = 0; s < steps; s++) {
      x += pick(lr, l.wide ? [[-2, 1], [-1, 3], [0, 2], [1, 3], [2, 1]] : [[-1, 2], [0, 1], [1, 2]]);
      y += Math.min(pick(lr, [[-1, 2], [0, 6], [1, 2]]), y >= H - 3 ? 0 : 1);
      const k = lr(), g = lr();
      if (k < bloom) put(x, y, "*", "bloom");
      else put(x, y, glyphs[Math.floor(g * glyphs.length)], "leaf");
    }
  }

  // 3. Rows as colour runs, empty top trimmed, then the pot.
  const first = grid.findIndex((row) => row.some((c) => c.kind !== " "));
  const rows: Run[][] = grid.slice(first < 0 ? H - 1 : first).map((row) => {
    const out: Run[] = [];
    for (const c of row) {
      const last = out[out.length - 1];
      if (last && last.kind === c.kind) last.text += c.ch;
      else out.push({ kind: c.kind, text: c.ch });
    }
    return out;
  });
  // Rim flares around the trunk's footprint on the bottom row.
  const foot = grid[H - 1].flatMap((c, x) => (c.kind === "wood" ? [x] : []));
  const bx = base - 15;
  const lo = Math.max(bx + 3, Math.min(...foot, base));
  const hi = Math.min(bx + 27, Math.max(...foot, base));
  const pad = " ".repeat(bx);
  rows.push([{ kind: "pot", text: `${pad}:${"_".repeat(lo - bx - 3)}./${"~".repeat(hi - lo + 1)}\\.${"_".repeat(bx + 27 - hi)}:` }]);
  rows.push([{ kind: "pot", text: `${pad} \\${" ".repeat(27)}/` }]);
  rows.push([{ kind: "pot", text: `${pad}  \\${"_".repeat(25)}/` }]);
  rows.push([{ kind: "pot", text: `${pad}  (_)${" ".repeat(21)}(_)` }]);
  return rows;
}
