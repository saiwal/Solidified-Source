/**
 * OptionalFields.tsx
 * The composers' optional metadata (summary, series, categories…) as a row of
 * chips: each chip opens its own field below the row, so a docked composer
 * spends its height on the editor instead of on empty inputs.
 *
 * Narrow (dock, modal, phone): chips. A field opens by itself once it has a
 * value — also when a draft or an edited item loads after mount — and then
 * stays open while it is typed in, even emptied, so it never vanishes under
 * the caret. A click on its chip overrides that both ways; a folded field that
 * has a value shows it on the chip, so nothing set is ever out of sight.
 *
 * Wide (ComposerShell's `aside` column, the `@3xl/composer` container query):
 * no chips, every field open under a small label. The switch is CSS only — the
 * fields are rendered once and only shown/hidden — so moving between dock and
 * fullscreen never remounts an input or loses what is in it.
 *
 * `leading` holds the always-on pickers (format, language, layout): rendered
 * at the head of the chip row, and stacked above the fields when wide.
 */

import { For, Show, createMemo, createSignal, createUniqueId, untrack, type Component } from "solid-js";
import type { JSX } from "@solidjs/web";
import { chipClass } from "@ui/Chip";
import { MdFillAdd } from "solid-icons/md";

export interface OptionalField {
  id: string;
  label: string;
  /** Has a value — opens the field on its own, and shows `summary` when folded. */
  filled: () => boolean;
  /** Offered at all — reactive (a feature flag that loads late, a reply). */
  when?: () => boolean;
  /** Short text for a folded chip; defaults to the label alone. */
  summary?: () => string;
  render: () => JSX.Element;
}

export interface OptionalFieldsProps {
  fields: OptionalField[];
  leading?: JSX.Element;
}

/** Wide-mode classes, in one place so the breakpoint can't drift between parts. */
export const WIDE = {
  hide: "@3xl/composer:hidden",
  label: "hidden @3xl/composer:block text-xs text-muted mb-1",
} as const;

const OptionalFields: Component<OptionalFieldsProps> = (props) => {
  // One open state per field, made once: the list is static per composer
  // (deliberate one-time read).
  const rows = untrack(() => props.fields).map((f) => {
    const [forced, setForced] = createSignal<boolean | null>(null);
    // Latches: true once filled, so emptying the field while typing keeps it.
    const auto = createMemo((prev?: boolean) => !!prev || f.filled());
    return { f, id: createUniqueId(), open: () => forced() ?? auto(), toggle: () => setForced((p) => !(p ?? untrack(auto))) };
  });

  const chipText = (r: (typeof rows)[number]) => {
    if (r.open() || !r.f.filled()) return r.f.label;
    const s = r.f.summary?.();
    return s ? `${r.f.label}: ${s}` : r.f.label;
  };

  return (
    <div class="space-y-2 @3xl/composer:space-y-4">
      {/* Wide, the chips are hidden; with no picker either, the row goes too
          so it leaves no gap above the fields. */}
      <div class="flex flex-wrap items-center gap-1.5 @3xl/composer:flex-col @3xl/composer:items-stretch @3xl/composer:gap-4 @3xl/composer:[&:not(:has(select))]:hidden">
        {props.leading}
        <For each={rows}>
          {(r) => (
            <Show when={r.f.when?.() ?? true}>
            <button
              type="button"
              aria-expanded={r.open() ? "true" : "false"}
              aria-controls={r.id}
              class={`${chipClass("neutral", "sm", r.open())} max-w-full ${WIDE.hide}`}
              onClick={() => r.toggle()}
            >
              <Show when={!r.open() && !r.f.filled()}>
                <MdFillAdd size={12} aria-hidden="true" />
              </Show>
              <span class="truncate max-w-[14rem]">{chipText(r)}</span>
            </button>
            </Show>
          )}
        </For>
      </div>
      <For each={rows}>
        {(r) => (
          <Show when={r.f.when?.() ?? true}>
            <div id={r.id} class={r.open() ? "" : "hidden @3xl/composer:block"}>
              <span class={WIDE.label}>{r.f.label}</span>
              {r.f.render()}
            </div>
          </Show>
        )}
      </For>
    </div>
  );
};

export default OptionalFields;
