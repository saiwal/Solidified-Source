// The text side of co-editing (collab.ts), pure so it can be checked alone:
// node --experimental-strip-types packages/spa-core/src/lib/collab-text.test.ts

/** A Y.Text change, as `YTextEvent.delta` gives it. */
export type Delta = { insert?: string | object; delete?: number; retain?: number }[];

/** The shared text after a remote change, with a selection carried through it. */
export function mapSelection(delta: Delta, s: number, e: number): [number, number] {
  let pos = 0;
  for (const op of delta) {
    if (op.retain) pos += op.retain;
    else if (op.insert !== undefined) {
      const n = typeof op.insert === "string" ? op.insert.length : 1;
      if (pos < s) s += n;
      if (pos < e) e += n;
      pos += n;
    } else if (op.delete) {
      if (pos < s) s -= Math.min(op.delete, s - pos);
      if (pos < e) e -= Math.min(op.delete, e - pos);
    }
  }
  return [s, e];
}

/** `old` → `next` as one splice (common prefix and suffix kept): what a textarea edit did. */
export function splice(old: string, next: string): { at: number; del: number; ins: string } | null {
  if (old === next) return null;
  let a = 0;
  while (a < old.length && a < next.length && old[a] === next[a]) a++;
  let b = 0;
  while (b < old.length - a && b < next.length - a && old[old.length - 1 - b] === next[next.length - 1 - b]) b++;
  return { at: a, del: old.length - a - b, ins: next.slice(a, next.length - b) };
}

