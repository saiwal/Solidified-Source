// Text for the stylesheet to print, as CSS strings on <html>: --w-like is the
// word, --key-post-like the key that does it. Words come from i18n and keys
// from the live keymap (the user's own included), so index.css spells out
// neither.
import { createEffect } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { bindings, keyLabel } from "@utsukta/spa-core/lib/shortcuts";

/** Each entry becomes a custom property on <html>, and goes when it leaves the list. */
export function rootText(texts: () => Record<string, string>): void {
  createEffect(texts, (now) => {
    const { style } = document.documentElement;
    const names = Object.keys(now);
    for (const n of names) style.setProperty(`--${n}`, JSON.stringify(now[n]));
    return () => { for (const n of names) style.removeProperty(`--${n}`); };
  });
}

/** What stands in a post's bottom rule, and the other controls printed as words. */
const ROW = ["like", "dislike", "boost", "star", "folder", "comments", "reply", "more"];
const WORDS = ["theme", "layout", "help", "info", "scroll", "mute", "share"];

// In characters of the theme's font. Measured, not counted: Devanagari isn't monospaced.
const ctx = document.createElement("canvas").getContext("2d")!;
function columns(text: string): number {
  ctx.font = `15px ${getComputedStyle(document.documentElement).getPropertyValue("--term-font")}`;
  return ctx.measureText(text).width / ctx.measureText("0").width;
}

export function keyVars(): void {
  const { t } = useI18n();
  const words = (list: string[]) => list.map((w) => [`w-${w}`, t(`layout.keys_${w}` as "layout.keys_like")]);
  rootText(() => {
    const row = words(ROW);
    // A post is 83 columns wide; each control takes 4 more for its key and the
    // rule around it, the counts 6. A language that doesn't fit (German needs
    // 111) sets no words, and the stylesheet prints its glyphs.
    const fits = columns(row.map(([, w]) => w).join("")) + 4 * ROW.length + 6 <= 83;
    return Object.fromEntries([
      ...words(WORDS),
      ...(fits ? row : []),
      ...bindings().map((b) => [`key-${b.action.replace(/[._]/g, "-")}`, keyLabel(b.key)]),
    ]);
  });
}
