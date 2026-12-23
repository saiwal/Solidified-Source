/**
 * SlugField.tsx
 * Label + font-mono slug input + ↻ autofill-from-title button, shared by
 * Article and Webpage composers (Webpage previously had this button,
 * Article didn't — both now render the same component).
 */

import { Show, createSignal, untrack, type Component } from "solid-js";
import { MdOutlineEdit, MdFillCheck } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { slugify } from "../lib/slugify";
import { Button, IconButton } from "@ui/Button";
import { Input } from "@ui/Field";

export interface SlugFieldProps {
  value: () => string;
  onInput: (v: string) => void;
  /** Source text the ↻ button derives the slug from (the composer's title signal). */
  title: () => string;
  /** Hide the "Slug" label above the input — the placeholder already names the field. */
  hideLabel?: boolean;
  /** Override the default "Slug" label (e.g. for a differently-named identifier field). */
  label?: string;
  /** Override the default "url-slug" placeholder. */
  placeholder?: string;
  /**
   * Inline mode: the slug is a muted `<prefix><slug> ✎` line (under the
   * title) that turns into the input on click. An empty slug previews the
   * one the title would give, which the composer saves. Pass "" for a slug with no public path (blocks).
   */
  prefix?: string;
  /** Editing: the address the item has while no slug was ever set. */
  current?: string;
}

const SlugField: Component<SlugFieldProps> = (props) => {
  const { t } = useI18n();
  const [editing, setEditing] = createSignal(false);

  const field = (inline: boolean) => (
    <div class="flex items-center gap-1.5">
      <Show when={inline && props.prefix}>
        <span class="shrink-0 text-xs text-muted font-mono">{props.prefix}</span>
      </Show>
      <Input
        class="flex-1 min-w-0 font-mono"
        size={inline ? "sm" : undefined}
        type="text"
        // Focus once the clone is in the page (Solid 2: refs see an inert copy).
        ref={inline ? (el: HTMLInputElement) => void requestAnimationFrame(() => el.focus()) : undefined}
        placeholder={props.placeholder ?? t("editor.slug_placeholder")}
        value={props.value()}
        onInput={(e) => props.onInput(e.currentTarget.value)}
        onKeyDown={inline ? (e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); setEditing(false); } } : undefined}
      />
      <Button
        variant="ghost"
        size="sm"
        title={t("editor.generate_slug")}
        onClick={() => props.onInput(slugify(props.title()))}
      >
        ↻
      </Button>
      <Show when={inline}>
        <IconButton label={t("editor.slug_done")} size="sm" onClick={() => setEditing(false)}>
          <MdFillCheck size={14} />
        </IconButton>
      </Show>
    </div>
  );

  // The variant is fixed per mount (deliberate one-time read).
  if (untrack(() => props.prefix) !== undefined) {
    return (
      <Show
        when={editing()}
        fallback={
          <button
            type="button"
            class="flex items-center gap-1.5 max-w-full text-xs text-muted hover:text-txt font-mono py-0.5"
            aria-label={t("editor.edit_slug")}
            onClick={() => setEditing(true)}
          >
            <span class="truncate">
              {props.prefix}
              <span class={props.value() ? "" : "opacity-70"}>{props.value() || props.current || slugify(props.title()) || t("editor.slug_placeholder")}</span>
            </span>
            <MdOutlineEdit size={12} class="shrink-0" aria-hidden="true" />
          </button>
        }
      >
        {field(true)}
      </Show>
    );
  }

  return (
    <div class="flex-1 min-w-0">
      <Show when={!props.hideLabel}>
        <label class="block text-xs text-muted mb-1">{props.label ?? t("editor.slug_label")}</label>
      </Show>
      <div class="flex items-center gap-1.5">
        <Input
          class="flex-1 font-mono"
          type="text"
          placeholder={props.placeholder ?? t("editor.slug_placeholder")}
          value={props.value()}
          onInput={(e) => props.onInput(e.currentTarget.value)}
        />
        <Button
          variant="ghost"
          size="sm"
          title={t("editor.generate_slug")}
          onClick={() => props.onInput(slugify(props.title()))}
        >
          ↻
        </Button>
      </div>
    </div>
  );
};

export default SlugField;
