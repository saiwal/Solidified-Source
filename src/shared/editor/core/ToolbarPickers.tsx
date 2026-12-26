/**
 * ToolbarPickers.tsx
 *
 * Dropdown panels for the EditorToolbar's colour / size / font buttons, which
 * used to collect their value through window.prompt(). Same dropdown shell as
 * EmojiPicker (useDropdown + a floating panel), so the toolbar has one popup
 * behaviour rather than two.
 *
 * Selection safety: the toolbar restores the editor's last range before every
 * exec (EditorToolbar's lastRange/focusEditor), so opening a panel is fine.
 * Option buttons still fire on mousedown with preventDefault, matching Btn —
 * that keeps the contenteditable selection visible while the panel is open.
 * The *trigger* buttons need it too: without it, opening a panel blurs the
 * surface, and in browsers that don't focus a button on click the blur carries
 * no relatedTarget, so RichEditor's toolbar guard misses and it re-renders the
 * surface — detaching the very range lastRange saved, so the exec applied
 * nothing (colour / highlight / font / size all silently did nothing).
 */

import { For, Show, onCleanup } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Portal } from "@solidjs/web";
import { topLayer } from "@utsukta/spa-core/lib/top-layer";
import { useDropdown } from "@utsukta/spa-core/lib/useDropdown";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Button, iconButtonClass } from "@ui/Button";

const PANEL =
  "z-50 bg-surface border border-rim rounded-lg shadow-xl p-2 max-h-72 overflow-y-auto";

function triggerClass(open: boolean) {
  return `${iconButtonClass("default", "sm")} ${open ? "bg-elevated text-txt" : ""}`;
}

/** Fires on mousedown so the editor selection survives the click. */
// Mouse acts on mousedown (so the editor keeps its selection); a keyboard
// Enter/Space only fires click, with detail 0 — without that branch the
// pickers couldn't be used from the keyboard at all.
// (Two handlers rather than one spread object: solid's compiler turns a
// multi-line class on a spread element into an unterminated string.)
function press(fn: () => void) {
  return (e: MouseEvent) => { e.preventDefault(); fn(); };
}
function keyPress(fn: () => void) {
  return (e: MouseEvent) => { if (e.detail === 0) fn(); };
}

// ── Colour ───────────────────────────────────────────────────────────────────

// Tailwind-500 hues plus black/white: readable on both the light and the dark
// themes whether used as text colour or as a highlight.
const SWATCHES = [
  "#ef4444", "#f97316", "#eab308", "#84cc16", "#22c55e", "#14b8a6",
  "#06b6d4", "#3b82f6", "#6366f1", "#a855f7", "#ec4899", "#78716c",
  "#000000", "#525252", "#a3a3a3", "#ffffff",
];

export function ColorPicker(props: {
  title: string;
  icon: JSX.Element;
  onPick: (color: string) => void;
  /** Rendered above the swatches — highlight uses it to clear the mark. */
  clearLabel?: string;
  onClear?: () => void;
}) {
  const { t } = useI18n();
  const { open, toggle, setOpen, floatStyle, setTriggerRef, setPanelRef } =
    useDropdown({ placement: "top-start", offset: 4 });

  const pick = (c: string) => {
    props.onPick(c);
    setOpen(false);
  };

  return (
    <>
      <button ref={setTriggerRef} type="button" title={props.title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggle} class={triggerClass(open())}>
        {props.icon}
      </button>

      <Show when={open()}>
        <Portal mount={topLayer()}>
        <div ref={setPanelRef} data-editor-popup class={`${PANEL} w-52`} style={floatStyle()}>
          <Show when={props.onClear}>
            <button type="button"
                    onMouseDown={press(() => { props.onClear!(); setOpen(false); })} onClick={keyPress(() => { props.onClear!(); setOpen(false); })}
                    class="w-full mb-2 px-2 py-1 text-xs rounded text-txt hover:bg-elevated text-left">
              {props.clearLabel}
            </button>
          </Show>

          <div class="grid grid-cols-8 gap-1">
            <For each={SWATCHES}>
              {(c) => (
                <button type="button" title={c} onMouseDown={press(() => pick(c))} onClick={keyPress(() => pick(c))}
                        style={{ "background-color": c }}
                        class="w-5 h-5 rounded border border-rim hover:scale-110 transition-transform" />
              )}
            </For>
          </div>

          {/* The OS colour dialog outlives a click, and useDropdown closes the
              panel on any document click — which would unmount this input
              before its change event ever fired. stopPropagation keeps the
              panel open until a colour actually comes back. */}
          <label class="mt-2 flex items-center gap-2 px-1 text-xs text-muted cursor-pointer">
            <input type="color" class="w-6 h-6 bg-transparent cursor-pointer"
                   onClick={(e) => e.stopPropagation()}
                   onChange={(e) => pick(e.currentTarget.value)} />
            <span>{t("ui.custom")}…</span>
          </label>
        </div>
        </Portal>
      </Show>
    </>
  );
}

// ── Prompt panel ─────────────────────────────────────────────────────────────

export interface PromptField {
  key: string;
  label: string;
  /** Prefilled value; also what the field resets to each time the panel opens. */
  value?: string;
  type?: "text" | "number";
}

/**
 * A small labelled-input panel, replacing window.prompt() for the toolbar's
 * insert buttons (link, media, table, spoiler, quote author).
 *
 * prompt() blurs the contenteditable and drops its selection — which is the
 * entire reason link() used to carry a manual range save/restore around it —
 * is unstyled, and is blocked outright in sandboxed iframes. This panel
 * renders inside the toolbar, which RichEditor's blur guard already treats as
 * "focus is still in the editor", so the surface is not re-rendered underneath
 * it and the toolbar's own lastRange/focusEditor restores the caret on submit.
 *
 * A <div> rather than a <form>: composers are mounted inside real forms in
 * places (EventCreatorModal, ProfileEditView) and the parser drops a nested
 * form, so Enter is handled by hand instead.
 */
export function PromptPanel(props: {
  title: string;
  icon: JSX.Element;
  fields: PromptField[];
  submitLabel: string;
  disabled?: boolean;
  onSubmit: (values: Record<string, string>) => void;
  /** Runs on the button press; true = it did something else, don't open. */
  instead?: () => boolean;
  /** Receives an "open this panel" function — the toolbar's Ctrl+K. */
  opener?: (open: (() => void) | undefined) => void;
}) {
  const { open, toggle, setOpen, floatStyle, setTriggerRef, setPanelRef } =
    useDropdown({ placement: "top-start", offset: 4 });
  props.opener?.(() => { if (!props.disabled) setOpen(true); });
  onCleanup(() => props.opener?.(undefined));

  const inputs = new Map<string, HTMLInputElement>();

  const submit = () => {
    props.onSubmit(
      Object.fromEntries(props.fields.map((f) => [f.key, inputs.get(f.key)?.value.trim() ?? ""])),
    );
    setOpen(false);
  };

  return (
    <>
      <button
        ref={setTriggerRef}
        type="button"
        title={props.title}
        disabled={props.disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { if (!props.disabled && (open() || !props.instead?.())) toggle(); }}
        class={
          props.disabled
            ? "px-1.5 py-0.5 rounded text-muted/40 cursor-not-allowed"
            : triggerClass(open())
        }
      >
        {props.icon}
      </button>

      <Show when={open()}>
        <Portal mount={topLayer()}>
        <div
          ref={setPanelRef}
          data-editor-popup
          class={`${PANEL} w-60 flex flex-col gap-2`}
          style={floatStyle()}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); submit(); }
            if (e.key === "Escape") setOpen(false);
          }}
        >
          <For each={props.fields}>
            {(f, i) => (
              <label class="flex flex-col gap-1 text-xs text-muted">
                {f.label}
                <input
                  ref={(el) => {
                    inputs.set(f.key, el);
                    // Straight into the first field, so the panel costs the
                    // same keystrokes prompt() did.
                    if (i() === 0) queueMicrotask(() => el.focus());
                  }}
                  type={f.type ?? "text"}
                  value={f.value ?? ""}
                  class="px-2 py-1 text-xs rounded border border-rim bg-elevated text-txt
                         outline-none focus:border-accent/50"
                />
              </label>
            )}
          </For>
          <Button size="sm" class="self-end" onClick={submit}>
            {props.submitLabel}
          </Button>
        </div>
        </Portal>
      </Show>
    </>
  );
}

// ── Size / font ──────────────────────────────────────────────────────────────

export interface MenuOption {
  /** The bbcode attribute value, e.g. "large" or "monospace". */
  value: string;
  /** Inline style previewing the option, so the row shows what it does. */
  preview: JSX.CSSProperties;
}

/**
 * Option list where each row is rendered in the style it applies. The values
 * are CSS keywords, which are not translated — so the preview *is* the label
 * and no locale keys are needed for the options themselves.
 */
export function OptionMenu(props: {
  title: string;
  icon: JSX.Element;
  options: MenuOption[];
  onPick: (value: string) => void;
}) {
  const { open, toggle, setOpen, floatStyle, setTriggerRef, setPanelRef } =
    useDropdown({ placement: "top-start", offset: 4 });

  return (
    <>
      <button ref={setTriggerRef} type="button" title={props.title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggle} class={triggerClass(open())}>
        {props.icon}
      </button>

      <Show when={open()}>
        <Portal mount={topLayer()}>
        <div ref={setPanelRef} data-editor-popup class={`${PANEL} w-44`} style={floatStyle()}>
          <For each={props.options}>
            {(o) => (
              <button type="button"
                      onMouseDown={press(() => { props.onPick(o.value); setOpen(false); })} onClick={keyPress(() => { props.onPick(o.value); setOpen(false); })}
                      class="w-full flex items-baseline justify-between gap-2 px-2 py-1
                             rounded text-txt hover:bg-elevated text-left">
                <span style={o.preview}>Aa</span>
                <span class="text-[0.625rem] text-muted shrink-0">{o.value}</span>
              </button>
            )}
          </For>
        </div>
        </Portal>
      </Show>
    </>
  );
}

// Keywords, not px: htmlToSource already round-trips <font size> through this
// exact vocabulary (its sizeMap), and they scale with the reader's font size.
// "x-small" is deliberately absent: execCommand("fontSize") only speaks the
// legacy 1-7 scale, which has no x-small slot, so it and "small" both mapped to
// 2 and htmlToSource's sizeMap read 2 back as "small" — picking x-small
// silently gave you small.
export const SIZE_OPTIONS: MenuOption[] = [
  "xx-small", "small", "medium", "large", "x-large", "xx-large",
].map((v) => ({ value: v, preview: { "font-size": v } }));

// Generic CSS families — every platform resolves these to something sensible,
// where a named font would silently fall back to the default off-platform.
export const FONT_OPTIONS: MenuOption[] = [
  "sans-serif", "serif", "monospace", "cursive", "fantasy",
].map((v) => ({ value: v, preview: { "font-family": v } }));
