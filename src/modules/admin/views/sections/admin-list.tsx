// What the Accounts and Channels lists share: search and sort tools, column
// headings, tick boxes with the bar they open, the pager, and running one
// request per ticked row.
import { createEffect, createSignal, For, Show, untrack, type JSX } from "solid-js";
import { MdOutlineArrow_downward, MdOutlineArrow_upward, MdOutlineClose } from "solid-icons/md";
import { translate, useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import { Button, IconButton } from "@ui/Button";
import { Select } from "@ui/Field";
import { SearchField } from "@ui/SearchField";
import { Skeleton } from "@ui/Skeleton";
import type { AdminListMeta, AdminListQuery } from "../../types";

export type SortLabel =
  | "admin.col_created" | "admin.col_last_login" | "admin.col_email" | "admin.col_service_class" | "admin.col_expires"
  | "admin.col_name" | "admin.col_last_active" | "admin.col_last_post";
/** Sort key, its label, and the direction it starts in. */
export type Sorts<S extends string> = [S, SortLabel, "asc" | "desc"][];
type View<S extends string> = Omit<AdminListQuery<S>, "filter">;

export const TICK = "relative z-10 mt-0.5 w-4 h-4 shrink-0 accent-accent cursor-pointer disabled:opacity-30 disabled:cursor-default";
/** The row's own button: its ::after covers the row, so all of it opens the
 *  panel; ticks and links sit above that with `relative z-10`. */
export const ROW_OPEN = "max-w-full text-left wrap-anywhere text-sm font-medium text-txt outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-accent";
export const rowClass = (picked: boolean) =>
  `hz-item hz-admin-row relative flex items-start gap-3 px-2 py-3 transition-colors hover:bg-elevated/40 ${picked ? "bg-elevated/60" : ""}`;

/** What sorting by `by` changes: the current key flips its direction. */
export const sortPatch = <S extends string>(view: View<S>, sorts: Sorts<S>, by: S): Partial<View<S>> =>
  by === view.sort
    ? { dir: view.dir === "asc" ? "desc" : "asc" }
    : { sort: by, dir: sorts.find(([key]) => key === by)![2] };

export function ListTools<S extends string>(props: {
  view: View<S>;
  sorts: Sorts<S>;
  searchLabel: string;
  onSearch: (search: string) => void;
  onSort: (by: S) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = createSignal(untrack(() => props.view.search));
  createEffect(text, (value) => {
    const timer = setTimeout(() => {
      if (value.trim() !== props.view.search) props.onSearch(value.trim());
    }, 300);
    return () => clearTimeout(timer);
  });
  return (
    <div class="hz-admin-tools flex flex-wrap items-center gap-x-4 gap-y-2">
      <SearchField
        class="flex-1 basis-56"
        value={text()}
        onInput={setText}
        label={props.searchLabel}
        placeholder={props.searchLabel}
        clearLabel={t("ui.clear")}
      />
      <div class="flex flex-1 sm:flex-none items-center gap-2">
        <label class="flex min-w-0 flex-1 items-center gap-2">
          <span class="shrink-0 text-xs text-muted">{t("admin.acc_sort")}</span>
          <Select class="min-w-28 flex-1" value={props.view.sort} onChange={(e) => props.onSort(e.currentTarget.value as S)}>
            <For each={props.sorts}>{([key, label]) => <option value={key}>{t(label)}</option>}</For>
          </Select>
        </label>
        <IconButton
          variant="outline"
          label={props.view.dir === "asc" ? t("admin.acc_sort_asc") : t("admin.acc_sort_desc")}
          onClick={() => props.onSort(props.view.sort)}
        >
          <Show when={props.view.dir === "asc"} fallback={<MdOutlineArrow_downward size={15} />}>
            <MdOutlineArrow_upward size={15} />
          </Show>
        </IconButton>
      </div>
    </div>
  );
}

/** A tab label with its count. Build tabs once, outside JSX that re-runs: new
 *  items would remount them and drop the keyboard focus when a count changes. */
export const countLabel = (label: () => string, count: () => number | undefined) => (
  <span>
    {label()}
    <Show when={count() !== undefined}>
      <span class="ml-1.5 text-xs font-normal tabular-nums">{count()}</span>
    </Show>
  </span>
);

/** "Select all", and on a wide list the column headings (children). */
export function ListHead(props: { checked: boolean; disabled?: boolean; onPick: (on: boolean) => void; wide: string; children: JSX.Element }) {
  const { t } = useI18n();
  return (
    <div class="hz-admin-head flex items-center gap-3 border-b border-rim px-2 pb-2 text-xs text-muted">
      <input
        type="checkbox"
        class={TICK}
        checked={props.checked}
        disabled={props.disabled}
        aria-label={t("admin.acc_select_all")}
        title={t("admin.acc_select_all")}
        onChange={(e) => props.onPick(e.currentTarget.checked)}
      />
      <span class={props.wide}>{t("admin.acc_select_all")}</span>
      {props.children}
    </div>
  );
}

export function SortHeading<S extends string>(props: { view: View<S>; by: S; label: string; onSort: (by: S) => void }) {
  const active = () => props.view.sort === props.by;
  return (
    <button
      type="button"
      aria-pressed={active() ? "true" : "false"}
      class={`inline-flex items-center gap-1 text-left transition-colors hover:text-txt ${active() ? "font-medium text-txt" : ""}`}
      onClick={() => props.onSort(props.by)}
    >
      {props.label}
      <span aria-hidden="true">{active() ? (props.view.dir === "asc" ? "▲" : "▼") : "↕"}</span>
    </button>
  );
}

/** Goes from the page the hub answered with: it steps back when the last one empties. */
export function Pager(props: { meta: AdminListMeta | undefined; onPage: (page: number) => void }) {
  const { t } = useI18n();
  return (
    <Show when={props.meta?.root_count ? props.meta : undefined}>
      {(m) => (
        <div class="hz-admin-pager flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-muted tabular-nums">
            {t("admin.showing_n_of", { n: `${m().offset + 1}–${m().offset + m().count}`, total: m().root_count })}
          </p>
          <Show when={m().root_count > m().limit}>
            <div class="flex gap-2">
              <Button variant="ghost" size="sm" disabled={m().offset === 0} onClick={() => props.onPage(m().offset / m().limit - 1)}>
                {t("admin.page_prev")}
              </Button>
              <Button variant="ghost" size="sm" disabled={!m().has_more} onClick={() => props.onPage(m().offset / m().limit + 1)}>
                {t("admin.page_next")}
              </Button>
            </div>
          </Show>
        </div>
      )}
    </Show>
  );
}

/** What can be done with the ticked rows; there only while some are. */
export function BulkBar(props: { count: number; onClear: () => void; children: JSX.Element }) {
  const { t } = useI18n();
  return (
    <Show when={props.count > 0}>
      <div
        role="toolbar"
        aria-label={t("admin.col_actions")}
        class="hz-admin-bulk sticky bottom-[4.75rem] lg:bottom-4 z-20 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-surface px-3 py-2 shadow-xl ring-1 ring-rim/60"
      >
        <IconButton label={t("ui.clear")} size="sm" onClick={props.onClear}>
          <MdOutlineClose size={16} />
        </IconButton>
        <span class="mr-auto text-sm font-medium text-txt tabular-nums">{t("admin.acc_selected", { n: props.count })}</span>
        {props.children}
      </div>
    </Show>
  );
}

export function ListSkeleton() {
  return (
    <div class="divide-y divide-rim/50">
      <For each={Array(6).fill(0)}>
        {() => (
          <div class="hz-admin-row flex items-start gap-3 px-2 py-3">
            <Skeleton class="h-4 w-4 shrink-0" />
            <div class="min-w-0 flex-1 space-y-2">
              <Skeleton class="h-4 w-56 max-w-full" />
              <Skeleton class="h-3 w-32" />
            </div>
          </div>
        )}
      </For>
    </div>
  );
}

/** One request per row (there is no batch endpoint): a refusal doesn't stop the
 *  rest. Says what happened and returns the refused rows. */
export async function runEach<T>(rows: T[], name: (row: T) => string, act: (row: T) => Promise<unknown>): Promise<T[]> {
  const failed: T[] = [];
  let error = "";
  for (const row of rows) {
    try {
      await act(row);
    } catch (e) {
      failed.push(row);
      error = e instanceof Error ? e.message : String(e);
    }
  }
  const done = rows.filter((r) => !failed.includes(r));
  if (failed.length) toast.error(translate("admin.acc_failed", { names: failed.map(name).join(", "), error }));
  if (done.length) toast.success(translate("admin.acc_done", { names: done.map(name).join(", ") }));
  return failed;
}
