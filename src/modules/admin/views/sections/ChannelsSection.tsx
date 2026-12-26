import { createSignal, createMemo, For, Show } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import SubPageContent from "@/shared/views/SubPageContent";
import { fetchAdminChannels, adminChannelAction } from "../../api";
import type { AdminChannel } from "../../types";
import { currentLocale, useI18n } from "@utsukta/spa-core/i18n";
import { Button } from "@ui/Button";
import { Input } from "@ui/Field";
import { Card } from "@ui/Card";
import { Badge } from "@ui/Badge";
import { EmptyState } from "@ui/EmptyState";

export default function ChannelsSection() {
  const { t } = useI18n();
  const [page, setPage] = createSignal(0);
  const [search, setSearch] = createSignal("");
  const [result, { refetch }] = createAsyncResource("admin-channels", page, fetchAdminChannels);

  const filtered = createMemo(() => {
    const q = search().toLowerCase().trim();
    const data = result()?.data ?? [];
    if (!q) return data;
    return data.filter(
      (ch) =>
        ch.channel_name.toLowerCase().includes(q) ||
        ch.channel_address.toLowerCase().includes(q),
    );
  });

  async function act(
    channel_id: number,
    action: "block" | "unblock" | "allowcode" | "disallowcode" | "delete",
  ) {
    if (action === "delete" && !confirm(t("admin.ch_delete_confirm"))) return;
    await adminChannelAction(channel_id, action);
    refetch();
  }

  return (
    <SubPageContent panel={false} title={t("admin.channels_title")} description={t("admin.channels_desc")}>

      <AsyncBoundary fallback={<Skeleton />}><Show when={result()}>
        {(r) => (
          <div class="space-y-4">
            {/* Toolbar */}
            <div class="flex items-center gap-3">
              <Input
                class="flex-1"
                type="search"
                placeholder={t("notify.filter_name")}
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
              />
              <span class="text-xs text-muted whitespace-nowrap shrink-0">
                {t("admin.ch_total", { n: r().meta.root_count })}
              </span>
            </div>

            {/* Cards */}
            <Show
              when={filtered().length > 0}
              fallback={
                <EmptyState>
                  {search() ? t("admin.ch_no_match") : t("admin.ch_none")}
                </EmptyState>
              }
            >
              <div class="@container space-y-2">
                <For each={filtered()}>
                  {(ch) => <ChannelCard channel={ch} onAct={act} />}
                </For>
              </div>
            </Show>

            {/* Pagination */}
            <div class="flex items-center justify-between pt-1">
              <span class="text-xs text-muted">
                {r().meta.root_count === 0
                  ? t("admin.ch_none")
                  : t("admin.showing_n_of", { n: `${r().meta.offset + 1}–${r().meta.offset + r().data.length}`, total: r().meta.root_count })}
              </span>
              <div class="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={page() === 0}
                  onClick={() => { setPage((p) => p - 1); setSearch(""); }}
                >
                  {t("admin.page_prev")}
                </Button>
                <span class="text-xs text-muted px-1">{page() + 1}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!r().meta.has_more}
                  onClick={() => { setPage((p) => p + 1); setSearch(""); }}
                >
                  {t("admin.page_next")}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Show></AsyncBoundary>
    </SubPageContent>
  );
}

// ── Channel card ──────────────────────────────────────────────────────────────

function ChannelCard(props: {
  channel: AdminChannel;
  onAct: (id: number, action: "block" | "unblock" | "allowcode" | "disallowcode" | "delete") => void;
}) {
  const { t } = useI18n();
  const ch = props.channel;
  const initials = ch.channel_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div class={`rounded-lg border bg-surface px-3 py-2.5 flex flex-wrap items-center gap-3 transition-colors
      ${ch.blocked ? "border-danger/60" : "border-rim"}`}>
      {/* Avatar */}
      <div class={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold
        ${ch.blocked
          ? "bg-danger-muted text-danger-txt"
          : "bg-accent/10 text-accent"}`}>
        {initials || "?"}
      </div>

      {/* Identity */}
      <div class="min-w-0 w-40 shrink-0">
        <p class="text-sm font-medium text-txt leading-tight truncate">{ch.channel_name}</p>
        <p class="text-[0.6875rem] text-muted font-mono truncate">@{ch.channel_address}</p>
      </div>

      {/* Badges + dates */}
      <div class="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
        <Show when={ch.blocked}>
          <Badge tone="danger" size="sm" class="shrink-0">
            {t("admin.ch_censored")}
          </Badge>
        </Show>
        <Show when={ch.allowcode}>
          <Badge tone="accent" size="sm" class="shrink-0">
            {t("admin.ch_code")}
          </Badge>
        </Show>
        <span class="text-[0.6875rem] text-muted hidden @2xl:block truncate">
          {t("admin.col_created")} {fmtDate(ch.channel_created)}
        </span>
      </div>

      {/* Actions */}
      <div class="flex flex-wrap items-center justify-end gap-1.5 ml-auto">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => props.onAct(ch.channel_id, ch.blocked ? "unblock" : "block")}
        >
          {ch.blocked ? t("admin.ch_uncensor") : t("admin.ch_censor")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => props.onAct(ch.channel_id, ch.allowcode ? "disallowcode" : "allowcode")}
        >
          {ch.allowcode ? t("admin.ch_disallow_code") : t("admin.ch_allow_code")}
        </Button>
        <Button variant="danger" size="sm" onClick={() => props.onAct(ch.channel_id, "delete")}>
          {t("admin.delete")}
        </Button>
      </div>
    </div>
  );
}

function fmtDate(s: string) {
  if (!s || s === "0001-01-01 00:00:00") return "—";
  try { return new Date(s).toLocaleDateString(currentLocale()); } catch { return "—"; }
}

function Skeleton() {
  return (
    <div class="space-y-2 animate-pulse">
      <div class="h-8 rounded-lg border border-rim bg-elevated/30" />
      {Array.from({ length: 6 }, () => (
        <Card class="hz-ledger-row px-3 py-2.5 flex items-center gap-3">
          <div class="w-8 h-8 rounded-full bg-elevated shrink-0" />
          <div class="w-40 shrink-0 space-y-1.5">
            <div class="h-3.5 w-28 rounded bg-elevated" />
            <div class="h-2.5 w-20 rounded bg-elevated opacity-60" />
          </div>
          <div class="flex-1" />
          <div class="flex gap-1.5 shrink-0">
            <div class="h-6 w-14 rounded bg-elevated" />
            <div class="h-6 w-18 rounded bg-elevated" />
            <div class="h-6 w-12 rounded bg-elevated" />
          </div>
        </Card>
      ))}
    </div>
  );
}
