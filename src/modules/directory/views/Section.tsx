// The frame every directory section shares: one header row (title, tools,
// page actions), an optional description, then the section's own content.
// The mobile back bar already names the section, so the title is md+ only.
import { createSignal, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { createMediaQuery } from "@solid-primitives/media";
import { MdOutlineClose, MdOutlineSearch } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import PageActions, { PageActionsLabel, type PageAction } from "@/shared/views/layout/PageActions";
import { IconButton } from "@ui/Button";
import { SearchField } from "@ui/SearchField";

import { Card, cardClass } from "@ui/Card";
import { Skeleton, SkeletonText } from "@ui/Skeleton";
export function Section(props: {
  title: string;
  description?: JSX.Element;
  /** Outlined icon buttons / switchers, left of the page actions. */
  tools?: JSX.Element;
  actions?: PageAction[];
  /** narrow: a form column. Default: the list/grid width. */
  narrow?: boolean;
  /** Frame the content in a reading panel (default). false for content that
   *  is already cards — a DirectoryCard grid — so cards don't nest in a card. */
  panel?: boolean;
  children: JSX.Element;
}) {
  return (
    <PageActionsLabel value={() => props.title}>
      <div class={`${props.narrow ? "max-w-3xl" : "max-w-5xl"} mx-auto px-4 md:px-6 py-6 space-y-4`}>
        <div class="space-y-1">
          <div class="flex items-center justify-end gap-2 flex-wrap">
            <h1 class="hz-module-title hidden md:block text-xl font-bold text-txt mr-auto">{props.title}</h1>
            {props.tools}
            <Show when={props.actions}>
              {(a) => <PageActions actions={a()} />}
            </Show>
          </div>
          <Show when={props.description}>
            <p class="text-sm text-muted max-w-prose">{props.description}</p>
          </Show>
        </div>
        <Show when={props.panel !== false} fallback={props.children}>
          <div class={`${cardClass()} p-2`}>{props.children}</div>
        </Show>
      </div>
    </PageActionsLabel>
  );
}

/**
 * Header search: an outlined icon until clicked, then a field with a submit
 * button and a close button.
 * Below md, where the title is hidden, it is always open: a lone icon there
 * left the header row looking empty.
 * `live` searches on every keystroke, for lists filtered client-side.
 */
export function SearchToggle(props: {
  applied: string;
  onSearch: (q: string) => void;
  placeholder: string;
  live?: boolean;
  onInput?: (q: string) => void;
}) {
  const { t } = useI18n();
  // Seeds: the field is local state once the user types.
  const initial = untrack(() => props.applied);
  const [open, setOpen] = createSignal(!!initial);
  const phone = createMediaQuery("(max-width: 767px)");
  const [input, setInput] = createSignal(initial);
  const update = (q: string) => {
    setInput(q);
    props.onInput?.(q);
    // Emptying the field drops the applied search too — the only way to on
    // phones, which have no close button.
    if (props.live || (!q && props.applied)) props.onSearch(q);
  };
  const close = () => {
    setOpen(false);
    setInput("");
    if (props.applied) props.onSearch("");
  };

  return (
    <Show
      when={open() || phone()}
      fallback={
        <IconButton
          label={t("directory.search")}
          variant="outline"
          pressed={!!props.applied}
          onClick={() => { setInput(props.applied); setOpen(true); }}
        >
          <MdOutlineSearch size={15} />
        </IconButton>
      }
    >
      {/* Below md: its own full-width line, first in the row. */}
      <form
        class="flex items-center gap-1.5 basis-full md:basis-auto md:w-80 order-first md:order-none"
        onSubmit={(e) => { e.preventDefault(); props.onSearch(input().trim()); }}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
      >
        <SearchField
          class="flex-1 min-w-0"
          value={input()}
          onInput={update}
          label={props.placeholder}
          clearLabel={t("ui.clear")}
          placeholder={props.placeholder}
          autofocus
        />
        <Show when={!props.live}>
          <IconButton label={t("directory.search")} variant="outline" type="submit">
            <MdOutlineSearch size={15} />
          </IconButton>
        </Show>
        <Show when={!phone()}>
          <IconButton label={t("directory.close")} size="sm" onClick={close}>
            <MdOutlineClose size={15} />
          </IconButton>
        </Show>
      </form>
    </Show>
  );
}

/** The grid of channel and hub cards. hz-dir-*: hooks for overlay themes. */
export const DIR_GRID = "hz-dir-grid grid gap-3 grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]";

/** DirectoryCards still loading: same grid, same parts, same hooks. */
export function CardGridSkeleton(props: { count: number }) {
  return (
    <div class={DIR_GRID} aria-hidden="true">
      <For each={Array.from({ length: props.count })}>
        {() => (
          <Card class="hz-dir-card flex flex-col overflow-hidden">
            <div class="flex items-center gap-3 p-4 pb-3">
              <Skeleton rounded="full" tone="overlay" class="hz-dir-avatar w-11 h-11" />
              <div class="min-w-0 flex-1 space-y-2">
                <Skeleton tone="overlay" class="h-3.5 w-32 max-w-full" />
                <Skeleton tone="overlay" class="h-3 w-40 max-w-full" />
              </div>
            </div>
            <div class="flex-1 px-4 pb-3"><SkeletonText lines={2} tone="overlay" /></div>
            <div class="hz-dir-actions flex items-center gap-2 px-4 py-3 border-t border-rim mt-auto">
              <Skeleton rounded="lg" tone="overlay" class="h-8 flex-1 min-w-24" />
            </div>
          </Card>
        )}
      </For>
    </div>
  );
}

/** A list row's classes: no border, a soft hover, actions always reachable. */
export const ROW = "rounded-xl hover:bg-elevated/40 items-center!";
