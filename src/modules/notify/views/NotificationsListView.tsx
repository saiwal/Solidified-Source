// src/modules/notify/views/NotificationsListView.tsx
import { createSignal, For, onCleanup, Show } from "solid-js";
import { liveSubscribeUser } from "@utsukta/spa-core/lib/live";
import { useNavigate } from "@solidjs/router";
import DOMPurify from "dompurify";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { useI18n } from "@utsukta/spa-core/i18n";
import { markNotifySeen, markAllSeen } from "@utsukta/spa-core/lib/markSeen";
import { resolveNotifyPath, connectionRequestId } from "@utsukta/spa-core/lib/notifyLink";
import { openConnectionRequestModal } from "@utsukta/spa-core/store/connection-request-modal";
import { fetchNotifications, type NotificationEntry } from "../api";
import { relativeTime } from "@utsukta/spa-core/lib/relativeTime";
import { MdOutlineDone_all, MdOutlineNotifications_none } from "solid-icons/md";
import PageActions from "@/shared/views/layout/PageActions";
import { Card } from "@ui/Card";
import { Avatar } from "@ui/Avatar";
import { ErrorState } from "@ui/ErrorState";


export default function NotificationsListView() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [marking, setMarking] = createSignal(false);

  const [entries, { refetch }] = createQueryResource<NotificationEntry[]>(
    "notifications-all",
    fetchNotifications,
    { initialValue: [] },
  );
  // Live layer: a new notification shows at once (no live: the usual refetch on focus).
  onCleanup(liveSubscribeUser((f) => { if (f.type === "notify") refetch(); }));

  function open(entry: NotificationEntry) {
    if (entry.notify_id) markNotifySeen(entry.notify_id);
    const connId = connectionRequestId(entry.notify_link);
    if (connId) {
      openConnectionRequestModal(connId);
      return;
    }
    const path = resolveNotifyPath(entry.notify_link);
    if (path.startsWith("/")) {
      navigate(path);
    } else if (entry.notify_link) {
      window.location.assign(entry.notify_link);
    }
  }

  async function handleMarkAllSeen() {
    if (marking()) return;
    setMarking(true);
    try {
      await markAllSeen("notify");
      await refetch();
    } finally {
      setMarking(false);
    }
  }

  const hasUnseen = () => (entries() ?? []).some((e) => !e.seen);

  return (
    <div class="hz-briefs max-w-3xl mx-auto px-4 py-6 space-y-6">
      {/* Page header */}
      <div class="flex items-center gap-3">
        <MdOutlineNotifications_none class="w-5 h-5 text-accent shrink-0" />
        <h1 class="hz-module-title hz-briefs-title text-lg font-semibold text-txt">{t("notify.all_title")}</h1>
        <Show when={!entries.loading && (entries() ?? []).length > 0}>
          <span class="text-xs text-muted tabular-nums ml-auto">
            {(entries() ?? []).length}
          </span>
        </Show>
        <PageActions actions={[{
          label: t("notify.mark_all_seen"), icon: MdOutlineDone_all, onClick: () => void handleMarkAllSeen(),
          disabled: marking(), show: !entries.loading && hasUnseen(),
        }]} />
      </div>

      {/* Loading skeleton */}
      <Show when={entries.loading}>
        <div class="bg-surface border border-rim rounded-2xl overflow-hidden animate-pulse divide-y divide-rim">
          <For each={[1, 2, 3, 4]}>
            {() => (
              <div class="px-4 py-3 flex items-center gap-3">
                <div class="w-8 h-8 rounded-full bg-elevated shrink-0" />
                <div class="h-3 bg-elevated rounded flex-1" />
                <div class="h-3 bg-elevated rounded w-10" />
              </div>
            )}
          </For>
        </div>
      </Show>

      {/* Error state */}
      <Show when={!entries.loading && entries.error}>
        <ErrorState
          message={String(entries.error?.message ?? entries.error)}
          retry={() => refetch()}
          retryLabel={t("notify.retry")}
        />
      </Show>

      {/* Empty state */}
      <Show
        when={!entries.loading && !entries.error && (entries() ?? []).length === 0}
      >
        <div class="flex flex-col items-center gap-3 py-16 text-muted">
          <MdOutlineNotifications_none class="w-10 h-10 opacity-30" />
          <p class="text-sm font-medium">{t("notify.empty")}</p>
        </div>
      </Show>

      {/* Notifications list */}
      <Show when={!entries.loading && (entries() ?? []).length > 0}>
        <Card raised class="hz-briefs-list overflow-hidden divide-y divide-rim">
          <For each={entries()}>
            {(entry) => (
              <button
                type="button"
                onClick={() => open(entry)}
                data-seen={entry.seen ? "" : undefined}
                class={["hz-item hz-brief w-full text-left flex items-start gap-3 px-4 py-3 hover:bg-elevated transition-colors", { "opacity-60": !!entry.seen }]}
              >
                <Show when={entry.photo}>
                  <Avatar src={entry.photo} name={entry.name ?? ""} size={8} class="hz-face" />
                </Show>
                <div class="hz-brief-body min-w-0 flex-1">
                  <p class="hz-brief-text text-sm text-txt leading-snug">
                    <Show when={entry.name}>
                      <span class="hz-brief-who font-semibold">{entry.name} </span>
                    </Show>
                    <span
                      innerHTML={DOMPurify.sanitize(entry.message ?? "")}
                    />
                  </p>
                  <div class="hz-brief-when flex items-center gap-1.5 mt-0.5">
                    <p class="text-xs text-muted">
                      {relativeTime(entry.when, t)}
                    </p>
                    <Show when={!entry.seen}>
                      <span class="hz-brief-new text-[0.625rem] font-bold text-accent uppercase tracking-wide">
                        {t("notify.new")}
                      </span>
                    </Show>
                  </div>
                </div>
              </button>
            )}
          </For>
        </Card>
      </Show>
    </div>
  );
}
