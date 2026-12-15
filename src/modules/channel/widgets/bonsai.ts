// SPDX-License-Identifier: GPL-3.0
//
// ASCII bonsai for the channel.bonsai widget: a 1:1 TypeScript port of the
// v2 engine of cbonsai (growTree_v2, updateBranch_v2, setDeltas_v2,
// applyLean, structuralCrowded, chooseString_v2, chooseColorResult_v2,
// advanceTrunkWiden, drawWidenedTrunk, drawBaseToGrid/drawPotRim base 1) and
// of its msaw PRNG (src/msaw.c).
//   Original: cbonsai, Copyright John Allbritten, https://gitlab.com/jallbrit/cbonsai
//   Fork ported: https://github.com/jakobrees/cbonsai (src/cbonsai.c, src/msaw.c)
// Licensed under the GNU General Public License v3.0, like its source.
//
// What differs from running cbonsai, all outside the engine:
//  - conf.seed is a 64-bit FNV-1a hash of the channel's nick, so a channel
//    always grows the same tree.
//  - Fixed W×H canvas instead of the terminal; lifeStart comes from the
//    channel's age (posts add a little); multiplier stays at the default 10.
//  - Non-live, procedural (cbonsai -P): besides the glyphs dying/dead
//    branches draw, every structural branch bursts into a cloud of leaf
//    walkers when it dies (generateLeaves_v2 / leafStep_v2).
//  - Foliage mask (ours): posts over the last 30 days decide what share of
//    leaf cells show; a hidden leaf reveals the wood under it. A fixed
//    per-cell roll, so more posts only ever add leaves.
//  - Leaf glyph set follows the calendar season (cbonsai's -c option).
//  - Branch removal is an in-order splice and blitTree is emulated as the
//    widened trunk under the skeleton, skeleton strings printed left to right.

export type Season = "spring" | "summer" | "autumn" | "winter";
// cbonsai's colour pairs: 20 trunk, 21 branch, 22 leaf 1, 23 leaf 2,
// 24 deadwood, 8 pot; "b" = A_BOLD. "bloom" is a leaf shown as a blossom.
export type Kind =
  | "p20" | "p20b" | "p21" | "p21b" | "p22" | "p22b" | "p23" | "p23b" | "p24" | "p8b" | "bloom" | " ";
export interface Run { kind: Kind; text: string }

const W = 80; // window columns (maxX)
const H = 36; // window rows (maxY)

// cbonsai's default leaves are "█,█,█,▒,▒".
const LEAVES: Record<Season, string[]> = {
  spring: ["█", "█", "█", "▒", "▒"],
  summer: ["█", "█", "█", "▒", "▒"],
  autumn: ["█", "█", "▒", "▒", "░"],
  winter: ["▒", "░", "░", "░", "▒"],
};
const DENSITY: Record<Season, number> = { spring: 1, summer: 1, autumn: 0.85, winter: 0.35 };

// ponytail: northern-hemisphere months; flip by 6 if a southern hub asks.
export function seasonOf(month: number): Season {
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  if (month >= 8 && month <= 10) return "autumn";
  return "winter";
}

// ── msaw (src/msaw.c) ─────────────────────────────────────────────────────
const M64 = (1n << 64n) - 1n;
const P_ARR = [3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n, 53n, 59n];
const ENTROPY_EXTRACTOR_1 = 0xb5ad4eceda1ce2a9n;
const ENTROPY_EXTRACTOR_2 = 0xa5a5a5a5a5a5a5a5n;
const rotl = (x: bigint, k: bigint) => ((x << k) | (x >> (64n - k))) & M64;

function buildEntropy(start: bigint, extractor: bigint): bigint {
  let x = start | 1n;
  const round = () => {
    x = (x * x) & M64;
    x = rotl(x, P_ARR[Number(x >> 60n)]) ^ rotl(x, 32n + (x & 7n));
    x = (x + extractor) & M64;
  };
  for (let i = 0; i < 4; i++) round();
  x ^= start;
  for (let i = 0; i < 7; i++) round();
  x ^= start;
  for (let i = 0; i < 4; i++) round();
  return x;
}

function buildStep(seed: bigint): bigint {
  let saved = 0n, used = 1, added = 0n;
  do {
    seed = buildEntropy(seed, ENTROPY_EXTRACTOR_1);
    const nibble = seed >> 60n;
    if (used & (1 << Number(nibble))) continue;
    used |= 1 << Number(nibble);
    saved |= nibble << (4n * added);
    added++;
  } while (added < 8n);
  used = 1;
  do {
    seed = buildEntropy(seed, ENTROPY_EXTRACTOR_2);
    const nibble = seed >> 60n;
    if (used & (1 << Number(nibble))) continue;
    used |= 1 << Number(nibble);
    saved |= nibble << (4n * added);
    added++;
  } while (added < 16n);
  return saved;
}

interface Msaw { x: bigint; w: bigint; s: bigint }

function msawNext(st: Msaw): number {
  st.x = rotl(st.x, P_ARR[Number(st.x >> 60n)]);
  st.x = (st.x * st.x) & M64;
  st.w = (st.w + st.s) & M64;
  st.x = (st.x + st.w) & M64;
  st.x = rotl(st.x, 32n);
  return Number(st.x & 0xffffffffn);
}

function msawSeed(seed: bigint): Msaw {
  const x = buildEntropy(seed, ENTROPY_EXTRACTOR_1);
  const w = buildEntropy(((x << 5n) - x) & M64, ENTROPY_EXTRACTOR_2);
  const st = { x, w, s: buildStep(x ^ rotl(w, P_ARR[Number(w & 0xfn)])) };
  for (let i = 0; i < 16; i++) msawNext(st);
  return st;
}

function msawSplit(parent: Msaw): Msaw {
  let hi = BigInt(msawNext(parent));
  let lo = BigInt(msawNext(parent));
  const x = (hi << 32n) | lo;
  hi = BigInt(msawNext(parent));
  lo = BigInt(msawNext(parent));
  const child = { x, w: (hi << 32n) | lo, s: parent.s };
  msawNext(child);
  msawNext(child);
  return child;
}

// mrand(): msaw_below with the mod<1 guard.
const mrand = (st: Msaw, mod: number) => (mod < 1 ? 0 : msawNext(st) % mod);

// ── cbonsai v2 ────────────────────────────────────────────────────────────
const DEADWOOD_CHANCE = 8;
const LEAN_MAX = 4;
const LEAN_DENOM = 4;
const SPLIT_MIN_DIST = 10;
const SHOOT_MIN_DIST = 10;
const SHOOT_RUN_MDIV = 6;
const SHOOT_LIFE_CAP_DIV = 3;
const SPLIT_SHOOT_GRACE = 6;
const TRUNK_MAX_HALF = 3;
const TRUNK_TAPER_DIV = 6;
const TRUNK_MIN_HEIGHT = 14;
const TRUNK_GROW_DIV = 12;
const TRUNK_RISE_COST = 4;
const MSAW_COSMETIC_SALT = 0x9e3779b97f4a7c15n;
const MSAW_WIDEN_SALT = 0xd1b54a32d192ed03n;
const MSAW_DEADWOOD_SALT = 0xbf58476d1ce4e5b9n;

// C integer division truncates toward zero.
const idiv = (a: number, b: number) => Math.trunc(a / b);

const trunk = 0, shootLeft = 1, shootRight = 2, dying = 3, dead = 4;
type BranchType = 0 | 1 | 2 | 3 | 4;

interface Branch {
  x: number; y: number; dx: number; dy: number; life: number; age: number; type: BranchType;
  shootCooldown: number; dripLeafCooldown: number; totalLife: number; multiplier: number;
  lean: number; splitDepth: number; shootGrace: number; deadwood: boolean; diebackLife: number;
  leafRng: Msaw; xHist: number[]; yHist: number[]; histCount: number; histIndex: number;
}

const BRANCH_HISTORY = 3;
const LEAF_PAD_BIAS = 1;
const LEAF_PAD_INWARD = 1;

function updatePositionHistory(b: Branch) {
  b.xHist[b.histIndex] = b.x;
  b.yHist[b.histIndex] = b.y;
  if (b.histCount < BRANCH_HISTORY) b.histCount++;
  b.histIndex = (b.histIndex + 1) % BRANCH_HISTORY;
}

function getAveragePosition(b: Branch): [number, number] {
  if (b.histCount === 0) return [b.x, b.y];
  let sx = 0, sy = 0;
  for (let i = 0; i < b.histCount; i++) { sx += b.xHist[i]; sy += b.yHist[i]; }
  return [idiv(sx, b.histCount), idiv(sy, b.histCount)];
}

const isEarlyTrunk = (age: number, totalLife: number) => age < idiv(totalLife * 14, 20);
const isYoungTrunk = (age: number, totalLife: number) => age < idiv(totalLife * 3, 20);

function getBranchRollThreshold(age: number, totalLife: number, multiplier: number): number {
  let dice = 3;
  if (isYoungTrunk(age, totalLife)) {
    dice = 12 - idiv(multiplier, 10);
  } else {
    const remainingLife = totalLife - age;
    if (remainingLife < idiv(totalLife, 4)) dice = 15 - idiv(multiplier, 4);
    else if (remainingLife < idiv(totalLife, 2)) dice = 10 - idiv(multiplier, 6);
    else dice = 5 - idiv(multiplier, 10);
  }
  return dice;
}

function applyLean(growth: Msaw, dx: number, lean: number, lo: number, hi: number): number {
  if (lean === 0) return dx;
  const s = lean > 0 ? 1 : -1;
  let strength = lean > 0 ? lean : -lean;
  if (strength > LEAN_MAX) strength = LEAN_MAX;
  if (mrand(growth, LEAN_DENOM) < strength) {
    dx += s;
    if (dx < lo) dx = lo;
    if (dx > hi) dx = hi;
  }
  return dx;
}

function setDeltas(type: BranchType, life: number, totalLife: number, age: number, multiplier: number,
                   lean: number, growth: Msaw): [number, number] {
  let dx = 0, dy = 0, dice: number;
  switch (type) {
    case trunk:
      if (age <= 2 || life < 4) {
        dy = 0;
        dx = mrand(growth, 3) - 1;
      } else if (isYoungTrunk(age, totalLife) || isEarlyTrunk(age, totalLife)) {
        let step = Math.trunc(multiplier * (isYoungTrunk(age, totalLife) ? 0.6 : 0.3));
        if (step < 1) step = 1;
        dy = age % step === 0 ? -1 : 0;
        dice = mrand(growth, 10);
        if (dice <= 0) dx = -2;
        else if (dice <= 3) dx = -1;
        else if (dice <= 5) dx = 0;
        else if (dice <= 8) dx = 1;
        else dx = 2;
      } else {
        dice = mrand(growth, 10);
        dy = dice > 3 ? -1 : 0;
        dice = mrand(growth, 20);
        if (dice <= 0) dx = -2;
        else if (dice <= 7) dx = -1;
        else if (dice <= 12) dx = 0;
        else if (dice <= 18) dx = 1;
        else dx = 2;
      }
      break;
    case shootLeft:
    case shootRight: {
      dice = mrand(growth, 10);
      if (dice <= 2) dy = -1;
      else if (dice <= 7) dy = 0;
      else dy = 1;
      const s = type === shootLeft ? -1 : 1;
      dice = mrand(growth, 10);
      if (dice <= 1) dx = 2 * s;
      else if (dice <= 5) dx = s;
      else if (dice <= 8) dx = 0;
      else dx = -s;
      break;
    }
    case dying:
      dice = mrand(growth, 10);
      if (dice <= 0) dy = -1;
      else if (dice <= 8) dy = 0;
      else dy = 1;
      dice = mrand(growth, 15);
      if (dice <= 0) dx = -3;
      else if (dice <= 2) dx = -2;
      else if (dice <= 5) dx = -1;
      else if (dice <= 8) dx = 0;
      else if (dice <= 11) dx = 1;
      else if (dice <= 13) dx = 2;
      else dx = 3;
      break;
    case dead:
      dice = mrand(growth, 12);
      if (dice <= 1) dy = -1;
      else if (dice <= 8) dy = 0;
      else dy = 1;
      dice = mrand(growth, 15);
      if (dice <= 1) dx = -3;
      else if (dice <= 3) dx = -2;
      else if (dice <= 5) dx = -1;
      else if (dice <= 8) dx = 0;
      else if (dice <= 10) dx = 1;
      else if (dice <= 12) dx = 2;
      else dx = 3;
      break;
  }
  if (type === trunk || type === shootLeft || type === shootRight) dx = applyLean(growth, dx, lean, -2, 2);
  return [dx, dy];
}

const trunkGlyph = (dx: number, dy: number) => (dy === 0 ? "/~" : dx < 0 ? "\\|" : dx === 0 ? "/|\\" : "|/");

function chooseString(leaves: string[], type: BranchType, life: number, dx: number, dy: number, cosmetic: Msaw): string {
  if (life < 4) type = dying;
  switch (type) {
    case trunk:
      return trunkGlyph(dx, dy);
    case shootLeft:
      return dy > 0 ? "\\" : dy === 0 ? "\\_" : dx < 0 ? "\\|" : dx === 0 ? "/|" : "/";
    case shootRight:
      return dy > 0 ? "/" : dy === 0 ? "_/" : dx < 0 ? "\\|" : dx === 0 ? "/|" : "/";
    default:
      return leaves[mrand(cosmetic, leaves.length)];
  }
}

function chooseColor(type: BranchType, cosmetic: Msaw): Kind {
  let r: number;
  switch (type) {
    case trunk:
      r = mrand(cosmetic, 4);
      return r < 2 ? "p20b" : r === 2 ? "p20" : "p21";
    case shootLeft:
    case shootRight:
      r = mrand(cosmetic, 10);
      return r < 2 ? "p20b" : r < 6 ? "p21b" : "p21";
    case dying:
      r = mrand(cosmetic, 6);
      return r < 3 ? "p22" : r < 5 ? "p22b" : "p23";
    default:
      r = mrand(cosmetic, 18);
      return r < 2 ? "p23b" : r < 8 ? "p22b" : "p22";
  }
}

function fnv1a64(s: string): bigint {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i++) h = ((h ^ BigInt(s.charCodeAt(i))) * 0x100000001b3n) & M64;
  return h;
}

interface SkelCell { str: string; kind: Kind; leaf: boolean; wood?: { str: string; kind: Kind } }
interface TrunkCell { str: string; widenHalf: number; widenTimer: number; splitDepth: number }

export function growBonsai(
  seed: string,
  ageDays: number,
  yearPosts: number,
  recentPosts: number,
  recentDays: number,
  season: Season,
): Run[][] {
  // Age sets the size: a sapling, full grown at ~3 years (sqrt: fast early).
  // The year's posts add a little on top, capped so age stays in charge.
  // A v2 trunk is ~lifeStart / TRUNK_RISE_COST rows tall.
  const age = Math.sqrt(Math.min(1, Math.max(0, ageDays) / 1095));
  const busy = Math.min(1, Math.log10(1 + yearPosts) / 3); // 1000 posts → 1
  const conf = { lifeStart: Math.round(16 + age * 52 + busy * 8), multiplier: 10, leaves: LEAVES[season] };

  const seed64 = fnv1a64(seed);
  const growth = msawSeed(seed64);
  const cosmetic = msawSeed(seed64 ^ MSAW_COSMETIC_SALT);
  const widenRng = msawSeed(seed64 ^ MSAW_WIDEN_SALT);
  const deadRng = msawSeed(seed64 ^ MSAW_DEADWOOD_SALT);

  const baseHeight = 4;
  const GH = H + baseHeight; // skeleton = grid_create(maxX, maxY + baseHeight)
  const skeleton: (SkelCell | null)[][] = Array.from({ length: GH }, () => Array(W).fill(null));
  const trunkPlane: (TrunkCell | null)[][] = Array.from({ length: GH }, () => Array(W).fill(null));
  const gridPut = (x: number, y: number, str: string, kind: Kind, leaf = false) => {
    if (x < 0 || x >= W || y < 0 || y >= GH) return;
    const prev = skeleton[y][x];
    const wood = leaf ? (prev?.leaf ? prev.wood : prev ? { str: prev.str, kind: prev.kind } : undefined) : undefined;
    skeleton[y][x] = { str, kind, leaf, wood };
  };
  const putStr = (x: number, y: number, s: string, kind: Kind) => {
    for (let i = 0; i < s.length; i++) gridPut(x + i, y, s[i], kind);
  };

  const trunkX = idiv(W, 2);
  const trunkY = H - 1 - baseHeight;
  const groundY = GH - baseHeight;
  let rimLo = trunkX, rimHi = trunkX;

  // drawBaseToGrid, base type 1
  const bx = trunkX - idiv(31, 2);
  const by = trunkY + 1;
  putStr(bx, by + 1, " \\                           / ", "p8b");
  putStr(bx, by + 2, "  \\_________________________/ ", "p8b");
  putStr(bx, by + 3, "  (_)                     (_)", "p8b");

  // drawPotRim, base type 1
  function drawPotRim(spanLo: number, spanHi: number) {
    let lo = spanLo, hi = spanHi;
    if (lo < bx + 3) lo = bx + 3;
    if (hi > bx + 27) hi = bx + 27;
    gridPut(bx, by, ":", "p8b");
    for (let gx = bx + 1; gx < lo - 2; gx++) gridPut(gx, by, "_", "p23b");
    gridPut(lo - 2, by, ".", "p20b");
    gridPut(lo - 1, by, "/", "p20b");
    for (let gx = lo; gx <= hi; gx++) gridPut(gx, by, "~", "p20b");
    gridPut(hi + 1, by, "\\", "p20b");
    gridPut(hi + 2, by, ".", "p20b");
    for (let gx = hi + 3; gx < bx + 30; gx++) gridPut(gx, by, "_", "p23b");
    gridPut(bx + 30, by, ":", "p8b");
  }
  drawPotRim(rimLo, rimHi);

  const list: Branch[] = [];
  const counters = { trunks: 0, shoots: 0, shootCounter: 5, trunkSplitCooldown: 0, shootSide: 0, shootRunRemaining: 0 };
  const spawn = (from: Branch, type: BranchType, life: number, totalLife: number, dripLeafCooldown: number,
                 extra: Partial<Branch> = {}) => {
    const leafRng = msawSplit(growth);
    list.push({
      x: from.x, y: from.y, dx: 0, dy: 0, life, age: 0, type, shootCooldown: conf.multiplier, dripLeafCooldown,
      totalLife, multiplier: from.multiplier, lean: 0, splitDepth: 0, shootGrace: 0, deadwood: false, diebackLife: 0,
      leafRng, xHist: [from.x, 0, 0], yHist: [from.y, 0, 0], histCount: 0, histIndex: 0,
      ...extra,
    });
  };

  // ── leafStep_v2 / generateLeaves_v2 ──
  interface Walker { x: number; y: number; rng: Msaw; outward: number }
  function leafStep(type: BranchType, ground: number, walkers: Walker[]) {
    const prevCount = walkers.length;
    for (let w = 0; w < prevCount; w++) {
      const wk = walkers[w];
      let dx = 0, dy = 0, dice: number;
      if (type === dying) {
        dice = mrand(wk.rng, 10);
        if (dice <= 0) dy = -1;
        else if (dice <= 8) dy = 0;
        else dy = 1;
        dice = mrand(wk.rng, 15);
        if (dice <= 0) dx = -3;
        else if (dice <= 2) dx = -2;
        else if (dice <= 5) dx = -1;
        else if (dice <= 8) dx = 0;
        else if (dice <= 11) dx = 1;
        else if (dice <= 13) dx = 2;
        else dx = 3;
      } else if (type === dead) {
        dice = mrand(wk.rng, 12);
        if (dice <= 1) dy = -1;
        else if (dice <= 8) dy = 0;
        else dy = 1;
        dice = mrand(wk.rng, 15);
        if (dice <= 1) dx = -3;
        else if (dice <= 3) dx = -2;
        else if (dice <= 5) dx = -1;
        else if (dice <= 8) dx = 0;
        else if (dice <= 10) dx = 1;
        else if (dice <= 12) dx = 2;
        else dx = 3;
      }
      if (wk.outward > 0) {
        if (dx === 0) dx = LEAF_PAD_BIAS;
        else if (dx < -LEAF_PAD_INWARD) dx = -LEAF_PAD_INWARD;
      } else if (wk.outward < 0) {
        if (dx === 0) dx = -LEAF_PAD_BIAS;
        else if (dx > LEAF_PAD_INWARD) dx = LEAF_PAD_INWARD;
      }
      if (dy > 0 && wk.y > ground - 2) dy--;

      const childRng = msawSplit(wk.rng);
      if (walkers.length < 4096) walkers.push({ x: wk.x, y: wk.y, rng: childRng, outward: wk.outward });

      wk.x += dx;
      wk.y += dy;

      if (wk.y >= 0 && wk.y < ground) {
        let kind: Kind;
        if (type === dying) kind = mrand(wk.rng, 6) === 0 ? "p22" : mrand(wk.rng, 2) === 0 ? "p23b" : "p23";
        else kind = mrand(wk.rng, 7) === 0 ? "p22b" : mrand(wk.rng, 2) === 0 ? "p23b" : "p23";
        gridPut(wk.x, wk.y, conf.leaves[mrand(wk.rng, conf.leaves.length)], kind, true);
      }
    }
  }
  function generateLeaves(type: BranchType, x: number, y: number, life: number, leafRng: Msaw, ground: number, outward: number) {
    const walkers: Walker[] = [{ x, y, rng: { ...leafRng }, outward }];
    for (let step = 0; step < life; step++) leafStep(type, ground, walkers);
  }

  function structuralCrowded(x: number, y: number, exceptIdx: number, minDist: number): boolean {
    for (let i = 0; i < list.length; i++) {
      if (i === exceptIdx) continue;
      const b = list[i];
      if (b.type !== trunk && b.type !== shootLeft && b.type !== shootRight) continue;
      if (Math.abs(b.x - x) + Math.abs(b.y - y) < minDist) return true;
    }
    return false;
  }

  function updateBranch(idx: number) {
    let b = list[idx];
    if (b.type !== trunk) b.life--;

    if (b.type === trunk) {
      if (mrand(growth, 66) === 0) b.life -= idiv(b.life, 2);
    } else if (b.type === shootLeft || b.type === shootRight) {
      if (mrand(growth, 20) === 0) b.life = idiv(b.life, 2);
    }

    b.age++;

    if (b.diebackLife > 0 && !b.deadwood && b.life <= b.diebackLife) b.deadwood = true;

    [b.dx, b.dy] = setDeltas(b.type, b.life, b.totalLife, b.age, b.multiplier, b.lean, growth);

    if (b.dy > 0 && b.y > groundY - 6) b.dy--;

    if (b.type === trunk) {
      if (b.dy < 0) b.life -= TRUNK_RISE_COST;
      else if (b.life < 4) b.life--;
    }

    if (b.life < 6 && b.type !== dead && !b.deadwood) {
      if (b.type !== dying || mrand(growth, 2) === 0) {
        spawn(b, dead, b.life, b.life, idiv(b.life, 4));
        b = list[idx];
      }
    } else if (b.type === shootLeft || b.type === shootRight) {
      if (b.life < 7 + idiv(b.multiplier, 5)) {
        if (mrand(growth, 2) === 0) {
          spawn(b, dying, b.life + 1, b.life + 1, idiv(b.life + 1, 4));
          b = list[idx];
        }
      } else if (b.dripLeafCooldown <= 0 && mrand(growth, 3) === 0) {
        spawn(b, dying, 5, 5, idiv(b.multiplier * 2, 3));
        b = list[idx];
        b.dripLeafCooldown = 7 + (25 - b.multiplier);
      }
    } else if (b.type === trunk && b.life < b.multiplier + 2 && !b.deadwood) {
      spawn(b, dying, b.life, b.life, idiv(b.life, 4));
      b = list[idx];
    } else if (b.type === trunk) {
      if (!isYoungTrunk(b.age, b.totalLife)) {
        let splitThreshold = 24 - b.multiplier + 2 * counters.trunks;
        const ageRatio = b.age / b.totalLife;
        if (ageRatio < 0.1) splitThreshold = idiv(splitThreshold * 2, 7);
        else if (ageRatio < 0.4) splitThreshold = idiv(splitThreshold * 3, 7);
        else splitThreshold = idiv(splitThreshold * 5, 7);
        if (splitThreshold < 2) splitThreshold = 2;

        if (counters.trunkSplitCooldown < 0 && !b.deadwood && mrand(growth, splitThreshold) === 0
            && !structuralCrowded(b.x, b.y, idx, SPLIT_MIN_DIST)) {
          counters.trunkSplitCooldown =
            2 + idiv((22 - conf.multiplier) * 3, 4) + Math.trunc((5 * (b.totalLife - b.age)) / b.totalLife);
          counters.trunks++;
          b.shootGrace = SPLIT_SHOOT_GRACE;
          b.shootCooldown = idiv(25 - b.multiplier, 4);
          const splitLife = b.life - mrand(growth, 6);
          const splitTotalLife = b.life - mrand(growth, 6);
          let divStrength = 1 + idiv(b.multiplier, 7);
          if (divStrength > LEAN_MAX) divStrength = LEAN_MAX;
          const side = mrand(growth, 2) === 0 ? 1 : -1;
          const clampLean = (l: number) => Math.max(-LEAN_MAX, Math.min(LEAN_MAX, l));
          const childLean = clampLean(b.lean + side * divStrength);
          const parentLean = clampLean(b.lean - side * divStrength);
          let childDieback = 0;
          if (mrand(deadRng, DEADWOOD_CHANCE) === 0)
            childDieback = idiv(splitTotalLife, 3) + mrand(deadRng, idiv(splitTotalLife, 6) + 1);
          spawn(b, trunk, splitLife, splitTotalLife, idiv(b.life, 4), {
            lean: childLean, splitDepth: b.splitDepth + 1, shootGrace: SPLIT_SHOOT_GRACE, diebackLife: childDieback,
          });
          b = list[idx];
          b.lean = parentLean;
          let splitCoef = idiv(32 - conf.multiplier, 5);
          if (splitCoef < 1) splitCoef = 1;
          b.life -= mrand(growth, 1) + Math.trunc((splitCoef * (b.totalLife - b.age)) / b.totalLife);
        }
      }

      const branchDice = getBranchRollThreshold(b.age, b.totalLife, b.multiplier);
      if (b.shootCooldown <= 0 && !b.deadwood && b.shootGrace <= 0
          && mrand(growth, branchDice) === 0
          && !structuralCrowded(b.x, b.y, idx, SHOOT_MIN_DIST)) {
        b.shootCooldown = counters.trunks + idiv(25 - b.multiplier, 6);
        let shootLife = idiv(b.life * 3, 4) + mrand(growth, b.multiplier) - 2;
        const shootCap = idiv(b.totalLife, SHOOT_LIFE_CAP_DIV) + idiv(b.multiplier, 3);
        if (shootLife > shootCap) shootLife = shootCap;
        if (shootLife < 8 + idiv(b.multiplier, 3)) shootLife = 8 + idiv(b.multiplier, 3);

        counters.shoots++;
        counters.shootCounter++;
        if (counters.shootRunRemaining <= 0) {
          counters.shootSide = counters.shootSide === shootLeft ? shootRight : shootLeft;
          counters.shootRunRemaining = 1 + mrand(growth, 1 + idiv(b.multiplier, SHOOT_RUN_MDIV));
        }
        const shootType = counters.shootSide as BranchType;
        counters.shootRunRemaining--;

        spawn(b, shootType, shootLife, shootLife, idiv(shootLife, 4), { lean: b.lean });
        b = list[idx];
        b.life -= mrand(growth, 3);
      }
    }
    counters.trunkSplitCooldown--;
    b.shootGrace--;
    b.shootCooldown--;
    b.dripLeafCooldown--;

    b.x += b.dx;
    b.y += b.dy;
    if (b.type !== dying && b.type !== dead) updatePositionHistory(b); // proceduralMode

    const displayType = (b.life < 4 ? dying : b.type) as BranchType;
    let kind = chooseColor(displayType, cosmetic);
    let str = chooseString(conf.leaves, displayType, b.life, b.dx, b.dy, cosmetic);
    let leaf = displayType === dying || displayType === dead;
    if (b.deadwood) {
      str = trunkGlyph(b.dx, b.dy);
      kind = mrand(cosmetic, 4) === 0 ? "p21" : "p24";
      leaf = false;
    }
    gridPut(b.x, b.y, str, kind, leaf);
  }

  function advanceTrunkWiden() {
    let apexY = trunkY;
    outer: for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < W; gx++) if (trunkPlane[gy][gx]) { apexY = gy; break outer; }
    }
    const height = trunkY - apexY;
    let baseHalf = 0;
    if (height >= TRUNK_MIN_HEIGHT) {
      baseHalf = 1 + idiv(height - TRUNK_MIN_HEIGHT, TRUNK_GROW_DIV);
      if (baseHalf > TRUNK_MAX_HALF) baseHalf = TRUNK_MAX_HALF;
    }
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < W; gx++) {
        const c = trunkPlane[gy][gx];
        if (!c) continue;
        let sh = baseHalf;
        for (let d = 0; d < c.splitDepth; d++) sh = idiv(sh * 4, 5);
        let target = sh - idiv(trunkY - gy, TRUNK_TAPER_DIV);
        if (target < 0) target = 0;
        if (c.widenHalf < target) {
          if (c.widenTimer > 0) c.widenTimer--;
          else { c.widenHalf++; c.widenTimer = mrand(widenRng, 8); }
        }
      }
    }
  }

  // ── growTree_v2 loop ──
  counters.shootSide = mrand(growth, 2) === 0 ? shootLeft : shootRight;
  const baseLean = mrand(growth, 3) - 1;
  list.push({
    x: trunkX, y: trunkY, dx: 0, dy: 0, life: conf.lifeStart, age: 0, type: trunk,
    shootCooldown: conf.multiplier, dripLeafCooldown: conf.multiplier + idiv(conf.lifeStart, 4),
    totalLife: conf.lifeStart, multiplier: conf.multiplier, lean: baseLean,
    splitDepth: 0, shootGrace: 0, deadwood: false, diebackLife: 0,
    leafRng: msawSplit(growth), xHist: [0, 0, 0], yHist: [0, 0, 0], histCount: 0, histIndex: 0,
  });

  let turn = 0;
  while (list.length > 0) {
    if (list[turn].life <= 0) {
      const b = list[turn];
      if (b.type !== dying && b.type !== dead && !b.deadwood && b.totalLife > 0) {
        const lifeRatio = b.age / b.totalLife;
        const [avgX, avgY] = getAveragePosition(b);
        let logFactor = 0;
        for (let d = b.age; d > 0; d >>= 1) logFactor++;
        const leafLife = Math.trunc(logFactor + lifeRatio * (b.type === trunk ? 4 : 3));
        const newType = b.type === trunk ? dead : dying;
        const outward = avgX < trunkX ? -1 : avgX > trunkX ? 1 : 0;
        generateLeaves(newType, avgX, avgY, leafLife, b.leafRng, trunkY + 1, outward);
      }
      list.splice(turn, 1);
      if (turn >= list.length) turn = 0;
      continue;
    }
    updateBranch(turn);

    const ub = list[turn];
    if (ub.type === trunk && !ub.deadwood && ub.x >= 0 && ub.x < W && ub.y >= 0 && ub.y < GH) {
      const tg = trunkGlyph(ub.dx, ub.dy);
      const tc = trunkPlane[ub.y][ub.x] ?? { str: tg, widenHalf: 0, widenTimer: 0, splitDepth: 0 };
      tc.str = tg;
      trunkPlane[ub.y][ub.x] = tc;
      tc.splitDepth = ub.splitDepth;
      if (tc.widenHalf === 0) tc.widenTimer = mrand(widenRng, 8);
    }

    advanceTrunkWiden();

    let lo = trunkX, hi = trunkX;
    for (let gx = 0; gx < W; gx++) {
      const c = trunkPlane[trunkY][gx];
      if (!c) continue;
      if (gx - c.widenHalf < lo) lo = gx - c.widenHalf;
      if (gx + c.widenHalf > hi) hi = gx + c.widenHalf;
    }
    if (lo !== rimLo || hi !== rimHi) {
      rimLo = lo; rimHi = hi;
      drawPotRim(rimLo, rimHi);
    }

    turn = (turn + 1) % list.length;
  }

  // ── Foliage mask (ours) ──
  const foliage = Math.min(1, recentPosts / 10) * DENSITY[season];
  const bloom = season === "winter" ? 0 : Math.min(0.15, recentDays / 120);
  const mask = msawSeed(seed64 ^ 0x5eed5eed5eed5eedn);
  for (const row of skeleton) {
    for (let x = 0; x < W; x++) {
      const show = msawNext(mask) / 2 ** 32, flower = msawNext(mask) / 2 ** 32;
      const c = row[x];
      if (!c?.leaf) continue;
      if (show >= foliage) row[x] = c.wood ? { str: c.wood.str, kind: c.wood.kind, leaf: false } : null;
      else if (flower < bloom) c.kind = "bloom";
    }
  }

  // ── blit: widened trunk body (drawWidenedTrunk) under the skeleton ──
  const out: { ch: string; kind: Kind }[][] = Array.from({ length: H }, () =>
    Array.from({ length: W }, () => ({ ch: " ", kind: " " as Kind })),
  );
  const print = (x: number, y: number, s: string, kind: Kind) => {
    if (y < 0 || y >= H) return;
    for (let i = 0; i < s.length; i++) if (x + i >= 0 && x + i < W) out[y][x + i] = { ch: s[i], kind };
  };
  for (let gy = 0; gy < GH; gy++) {
    const row = trunkPlane[gy];
    for (let gx = 0; gx < W; gx++) {
      const cell = row[gx];
      if (!cell) continue;
      let half = cell.widenHalf;
      let aboveOff = 99, belowOff = 99, aboveHalf = 0;
      if (gy > 0) {
        for (let o = -2; o <= 2; o++) {
          const up = trunkPlane[gy - 1][gx + o];
          if (up && Math.abs(o) < Math.abs(aboveOff)) { aboveOff = o; aboveHalf = up.widenHalf; }
        }
      }
      if (gy + 1 < GH) {
        for (let o = -2; o <= 2; o++) {
          if (trunkPlane[gy + 1][gx + o] && Math.abs(o) < Math.abs(belowOff)) belowOff = o;
        }
      }
      const isBase = belowOff === 99;
      if (isBase && aboveHalf > half) half = aboveHalf;
      if (half < 1) continue;

      const g = cell.str;
      const ledge = g[0];
      const redge = g.length > 0 ? g[g.length - 1] : "|";
      const fill = g.length === 3 ? g[1] : "|";
      let lh = half, rh = half;
      if (!isBase) {
        const wantRight = (aboveOff !== 99 && aboveOff > 0) || (belowOff !== 99 && belowOff > 0);
        const wantLeft = (aboveOff !== 99 && aboveOff < 0) || (belowOff !== 99 && belowOff < 0);
        if (wantRight && !wantLeft && lh > 0) lh--;
        else if (wantLeft && !wantRight && rh > 0) rh--;
      }
      let e = 0;
      while (e < rh && (gx + 1 + e >= W || !row[gx + 1 + e])) e++;
      if (gx + 1 + e < W && row[gx + 1 + e]) { rh = idiv(e - 1, 2); if (rh < 0) rh = 0; }
      e = 0;
      while (e < lh && (gx - 1 - e < 0 || !row[gx - 1 - e])) e++;
      if (gx - 1 - e >= 0 && row[gx - 1 - e]) { lh = idiv(e - 1, 2); if (lh < 0) lh = 0; }
      if (lh < 1 && rh < 1) continue;

      for (let d = -lh; d <= rh; d++) {
        if (d === 0) continue;
        if (d === -lh) print(gx + d, gy, ledge, "p21b");
        else if (d === rh) print(gx + d, gy, redge, "p21b");
        else print(gx + d, gy, fill, "p20");
      }
    }
  }
  for (let gy = 0; gy < H; gy++) {
    for (let gx = 0; gx < W; gx++) {
      const c = skeleton[gy][gx];
      if (c) print(gx, gy, c.str, c.kind);
    }
  }

  // Crop to what was drawn (the pot always included), so a sapling fills
  // the widget instead of sitting small in an empty 80-column canvas.
  const first = out.findIndex((row) => row.some((c) => c.kind !== " "));
  let minX = bx, maxX = bx + 30;
  for (const row of out) row.forEach((c, x) => { if (c.kind !== " ") { minX = Math.min(minX, x); maxX = Math.max(maxX, x); } });
  return out.slice(Math.max(0, first)).map((full) => {
    const row = full.slice(minX, maxX + 1);
    const runs: Run[] = [];
    for (const c of row) {
      const last = runs[runs.length - 1];
      if (last && last.kind === c.kind) last.text += c.ch;
      else runs.push({ kind: c.kind, text: c.ch });
    }
    return runs;
  });
}
