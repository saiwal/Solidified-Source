// src/shared/lib/helpable.ts
import { createEffect, onCleanup } from "solid-js";
import { useHelpMode } from "../store/help-mode";

const targets = new WeakMap<Element, () => string | undefined>();

/** The innermost element with a live help target under an event — nested
 *  targets (a button in a widget in a page) must open the most specific
 *  help, not the outermost. One whose target is empty doesn't count. */
function innermost(e: Event): Element | null {
  for (let n = e.target as Element | null; n; n = n.parentElement) if (targets.get(n)?.()) return n;
  return null;
}

/**
 * Ref factory: `<div ref={helpable(() => "nav.panel")}>` makes the element a
 * help-mode pick target. Setup (context, cleanup) runs when called during
 * render; the returned callback only attaches to the element — the shape
 * Solid 2 ref directives take.
 */
export function helpable(target: () => string | undefined) {
  const { helpMode, pick } = useHelpMode();
  let el: HTMLElement | undefined;

  const onClick = (e: MouseEvent) => {
    if (!helpMode()) return;
    // An empty/undefined target (e.g. an optional helpTarget prop a caller
    // didn't set) means this element opted out — let the click behave
    // normally instead of swallowing it for a no-op pick().
    const t = target();
    if (!t) return;
    // Capture phase runs outermost first: leave the click to a nested target.
    if (innermost(e) !== el) return;
    e.preventDefault();
    e.stopPropagation();
    pick(t);
  };

  // Controls that act on press (toolbar buttons fire on mousedown so the
  // editor keeps focus) would run before the click is caught — swallow it.
  const onPress = (e: Event) => {
    if (!helpMode() || innermost(e) !== el) return;
    e.preventDefault();
    e.stopPropagation();
  };

  // The look is the theme's (index.css, "Help mode"): everything with help
  // carries data-help while help mode is on, and "here" is the one a click opens.
  const mark = (v: "" | "here") => { if (el?.hasAttribute("data-help")) el.setAttribute("data-help", v); };
  createEffect(() => helpMode() && !!target(), (on) => { el?.toggleAttribute("data-help", on); });

  // mouseover (not mouseenter) so the mark moves to a nested target and back
  // as the pointer crosses into and out of it.
  const onMouseOver = (e: MouseEvent) => mark(innermost(e) === el ? "here" : "");
  const onLeave = () => mark("");

  onCleanup(() => {
    el?.removeEventListener("click", onClick, true);
    el?.removeEventListener("mousedown", onPress, true);
    el?.removeEventListener("pointerdown", onPress, true);
    el?.removeEventListener("mouseover", onMouseOver);
    el?.removeEventListener("mouseleave", onLeave);
  });

  return (node: HTMLElement) => {
    el = node;
    targets.set(node, target);
    node.addEventListener("click", onClick, true);
    node.addEventListener("mousedown", onPress, true);
    node.addEventListener("pointerdown", onPress, true);
    node.addEventListener("mouseover", onMouseOver);
    node.addEventListener("mouseleave", onLeave);
  };
}
