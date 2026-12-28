import { createMemo, createSignal, For, Show } from "solid-js";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { invalidate } from "@utsukta/spa-core/lib/query-client";
import { useI18n } from "@utsukta/spa-core/i18n";
import SubPageContent from "@/shared/views/SubPageContent";
import { fetchAdminChannels, adminChannelAction } from "../../api";
import type { AdminChannel, ChannelsQuery, ChannelSort } from "../../types";
import { Avatar } from "@ui/Avatar";
import { Button } from "@ui/Button";
import { Card } from "@ui/Card";
import { EmptyState } from "@ui/EmptyState";
import { ErrorState } from "@ui/ErrorState";
import { TabPanel, Tabs } from "@ui/Tabs";
import ChannelPanel, { ChannelBadges } from "./ChannelPanel";
import { ago, day } from "./account-bits";
import {
  BulkBar, countLabel, ListHead, ListSkeleton, ListTools, Pager, ROW_OPEN, rowClass, runEach, SortHeading, sortPatch, TICK, type Sorts,
} from "./admin-list";

type Tab = "all" | "censored" | "code";
type View = Omit<ChannelsQuery, "filter"> & { tab: Tab };

// Outside the component, so opening a channel from the list and coming back
// finds the same search, order and page.
const [view, setView] = createSignal<View>({ tab: "all", search: "", sort: "created", dir: "desc", page: 0 });

const SORTS: Sorts<ChannelSort> = [
  ["created", "admin.col_created", "desc"],
  ["name", "admin.col_name", "asc"],
  ["active", "admin.col_last_active", "desc"],
  ["post", "admin.col_last_post", "desc"],
];

// Shared by the heading line and the rows, so they line up.
const COLUMNS = "@2xl:grid @2xl:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem] @2xl:gap-x-3";

export default function ChannelsSection() {
  const { t } = useI18n();
  const [result, { refetch }] = createQueryResource(
    "admin-channels",
    (): ChannelsQuery => {
      const { tab, ...rest } = view();
      return { ...rest, filter: tab === "all" ? "" : tab };
    },
    fetchAdminChannels,
  );

  const [picked, setPicked] = createSignal<Set<number>>(new Set());
  const [busy, setBusy] = createSignal(false);
  const [open, setOpen] = createSignal<AdminChannel | null>(null);

  // The rows stay, dimmed, while the next search or page loads.
  const channels = () => result()?.data ?? [];
  const meta = () => result()?.meta;

  // Everything that changes which rows are listed; ticks don't outlive them.
  function change(patch: Partial<View>) {
    setPicked(new Set<number>());
    setView((v) => ({ ...v, page: 0, ...patch }));
  }
  const sortBy = (by: ChannelSort) => change(sortPatch(view(), SORTS, by));

  const pick = (ids: number[], on: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      for (const id of ids) on ? next.add(id) : next.delete(id);
      return next;
    });
  const ticked = createMemo(() => channels().filter((c) => picked().has(c.channel_id)));

  // Only refused rows stay ticked, ready for another try; those already `there`
  // need no request.
  async function run(rows: AdminChannel[], action: Parameters<typeof adminChannelAction>[1], there = (_: AdminChannel) => false) {
    if (busy()) return false;
    setBusy(true);
    const failed = await runEach(rows.filter((c) => !there(c)), (c) => c.channel_name, (c) => adminChannelAction(c.channel_id, action));
    setBusy(false);
    pick(rows.filter((c) => !failed.includes(c)).map((c) => c.channel_id), false);
    // Every tab and page of the list, and the admin pages that count or name channels.
    for (const key of ["admin-channels", "admin-accounts", "admin-summary"]) void invalidate([key]);
    return !failed.length;
  }
  const censor = (rows: AdminChannel[], on: boolean) => run(rows, on ? "block" : "unblock", (c) => c.blocked === on);
  const allowCode = (rows: AdminChannel[], on: boolean) => run(rows, on ? "allowcode" : "disallowcode", (c) => c.allowcode === on);

  async function censorOpen(c: AdminChannel, on: boolean) {
    if (await censor([c], on)) setOpen((o) => o && { ...o, blocked: on });
  }
  async function codeOpen(c: AdminChannel, on: boolean) {
    if (await allowCode([c], on)) setOpen((o) => o && { ...o, allowcode: on });
  }
  async function deleteOpen(c: AdminChannel) {
    if (confirm(t("admin.ch_delete_confirm", { name: c.channel_name, address: c.channel_address })) && (await run([c], "delete")))
      setOpen(null);
  }

  // Built once: see countLabel.
  const tab = (value: Tab, label: () => string) => ({ value, label: countLabel(label, () => meta()?.counts[value]) });
  const tabs = [
    tab("all", () => t("admin.acc_all")),
    tab("censored", () => t("admin.ch_censored")),
    tab("code", () => t("admin.ch_code")),
  ];

  return (
    <SubPageContent title={t("admin.channels_title")} description={t("admin.channels_desc")} wide>
      <Card class="hz-admin-list p-4 space-y-4">
        <ListTools
          view={view()}
          sorts={SORTS}
          searchLabel={t("admin.ch_search")}
          onSearch={(search) => change({ search })}
          onSort={sortBy}
        />

        <Tabs
          id="channels"
          variant="underline"
          label={t("admin.channels_title")}
          value={view().tab}
          onChange={(value) => change({ tab: value })}
          items={tabs}
        />

        <TabPanel tabs="channels" value={view().tab} class="@container space-y-6">
          <Show
            when={result()}
            fallback={
              <Show when={result.error} fallback={<ListSkeleton />}>
                {(e) => <ErrorState message={t("ui.load_failed")} detail={e().message} retry={refetch} retryLabel={t("ui.retry")} />}
              </Show>
            }
          >
            <section class={`transition-opacity ${result.loading ? "opacity-60" : ""}`}>
              <Show
                when={channels().length}
                fallback={<EmptyState size="sm">{view().search || view().tab !== "all" ? t("admin.ch_no_match") : t("admin.ch_none")}</EmptyState>}
              >
                <ListHead
                  checked={ticked().length === channels().length}
                  onPick={(on) => pick(channels().map((c) => c.channel_id), on)}
                  wide="@2xl:hidden"
                >
                  <div class={`hidden min-w-0 flex-1 ${COLUMNS}`}>
                    <SortHeading view={view()} by="name" label={t("admin.col_name")} onSort={sortBy} />
                    <SortHeading view={view()} by="active" label={t("admin.col_last_active")} onSort={sortBy} />
                    <SortHeading view={view()} by="post" label={t("admin.col_last_post")} onSort={sortBy} />
                    <SortHeading view={view()} by="created" label={t("admin.col_created")} onSort={sortBy} />
                  </div>
                </ListHead>
                <ul class="divide-y divide-rim/50">
                  <For each={channels()}>
                    {(channel) => (
                      <ChannelRow
                        channel={channel}
                        picked={picked().has(channel.channel_id)}
                        onPick={(on) => pick([channel.channel_id], on)}
                        onOpen={() => setOpen(channel)}
                      />
                    )}
                  </For>
                </ul>
              </Show>
            </section>
            <Pager meta={meta()} onPage={(page) => change({ page })} />
          </Show>
        </TabPanel>

        <BulkBar count={ticked().length} onClear={() => setPicked(new Set<number>())}>
          <Show when={ticked().some((c) => !c.blocked)}>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => void censor(ticked(), true)}>{t("admin.ch_censor")}</Button>
          </Show>
          <Show when={ticked().some((c) => c.blocked)}>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => void censor(ticked(), false)}>{t("admin.ch_uncensor")}</Button>
          </Show>
          {/* Allowing code is a matter of trust, so that one is done channel by channel. */}
          <Show when={ticked().some((c) => c.allowcode)}>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => void allowCode(ticked(), false)}>
              {t("admin.ch_disallow_code")}
            </Button>
          </Show>
        </BulkBar>
      </Card>

      <Show when={open()}>
        {(channel) => (
          <ChannelPanel
            channel={channel()}
            busy={busy()}
            onCensor={(on) => censorOpen(channel(), on)}
            onCode={(on) => codeOpen(channel(), on)}
            onDelete={() => void deleteOpen(channel())}
            onClose={() => setOpen(null)}
          />
        )}
      </Show>
    </SubPageContent>
  );
}

function ChannelRow(props: { channel: AdminChannel; picked: boolean; onPick: (on: boolean) => void; onOpen: () => void }) {
  const { t, locale } = useI18n();
  return (
    <li class={rowClass(props.picked)}>
      <input
        type="checkbox"
        class={TICK}
        checked={props.picked}
        aria-label={t("admin.acc_select", { name: props.channel.channel_name })}
        onChange={(e) => props.onPick(e.currentTarget.checked)}
      />
      <Avatar src={props.channel.photo} name={props.channel.channel_name} size={9} class="shrink-0" />
      <div class={`min-w-0 flex-1 space-y-1 @2xl:space-y-0 ${COLUMNS}`}>
        <div class="min-w-0 space-y-0.5">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button type="button" data-open class={`${ROW_OPEN} @2xl:truncate`} title={props.channel.channel_name} onClick={() => props.onOpen()}>
              {props.channel.channel_name}
            </button>
            <ChannelBadges channel={props.channel} />
          </div>
          <div class="flex min-w-0 flex-wrap gap-x-3 text-xs text-muted">
            <a href={`/channel/${props.channel.channel_address}`} class="relative z-10 max-w-full truncate text-accent-txt hover:underline">
              @{props.channel.channel_address}
            </a>
            <span class="max-w-full truncate">{props.channel.account_email}</span>
          </div>
        </div>
        <div class="flex flex-wrap gap-x-4 text-xs text-muted tabular-nums @2xl:contents">
          <span><span class="@2xl:hidden">{t("admin.col_last_active")} </span>{day(props.channel.channel_active, locale())}</span>
          <span><span class="@2xl:hidden">{t("admin.col_last_post")} </span>{ago(props.channel.channel_lastpost, locale()) || t("admin.acc_never")}</span>
          <span><span class="@2xl:hidden">{t("admin.col_created")} </span>{day(props.channel.channel_created, locale())}</span>
        </div>
      </div>
    </li>
  );
}
