import { createSignal, For, Show, createEffect } from "solid-js";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import SubPageContent from "@/shared/views/SubPageContent";
import PageActions from "@/shared/views/layout/PageActions";
import { MdOutlineRefresh } from "solid-icons/md";
import { fetchAdminQueueworker, saveQueueworkerSettings } from "../../api";
import type { QueueworkerSettings, WorkerJob } from "../../types";
import { Button } from "@ui/Button";
import { Field, Input } from "@ui/Field";
import { Card } from "@ui/Card";
import { DataTable } from "@ui/DataTable";
import type { DataTableColumn } from "@utsukta/spa-core/types/ui.types";
import { deepOf } from "@utsukta/spa-core/lib/deep";
import { useI18n } from "@utsukta/spa-core/i18n";

const jobColumns = (t: ReturnType<typeof useI18n>["t"]): DataTableColumn<WorkerJob>[] => [
  { key: "id", header: t("admin.col_id"), width: 5, class: "text-xs font-mono text-muted", cell: (job) => job.id },
  {
    key: "cmd",
    header: t("admin.col_command"),
    class: "text-xs font-mono text-txt truncate",
    cell: (job) => job.cmd || "—",
  },
  { key: "priority", header: t("admin.col_priority"), width: 6, class: "text-xs text-muted", cell: (job) => job.priority },
  {
    key: "status",
    header: t("admin.col_status"),
    width: 6,
    class: "text-xs",
    cell: (job) => (
      <Show when={job.reservation_id} fallback={<span class="text-muted">{t("admin.qw_queued")}</span>}>
        <span class="text-warning-txt">{t("admin.qw_active")}</span>
      </Show>
    ),
  },
];

export default function QueueworkerSection() {
  const { t } = useI18n();
  const [data, { refetch }] = createQueryResource("admin-queueworker", fetchAdminQueueworker);

  // Settings state seeded from loaded data
  const [settings, setSettings] = createSignal<QueueworkerSettings>({
    max_queueworkers: 4,
    queueworker_max_age: 300,
    queue_worker_sleep: 100,
    auto_queue_worker_sleep: 0,
  });
  const [saving, setSaving] = createSignal(false);
  const [saved, setSaved] = createSignal(false);

  createEffect(() => deepOf(data()?.settings), (s) => {
    if (s) setSettings(s);
  });

  function setSetting<K extends keyof QueueworkerSettings>(k: K, v: QueueworkerSettings[K]) {
    setSettings((p) => ({ ...p, [k]: v }));
  }

  async function onSave() {
    setSaving(true);
    try {
      await saveQueueworkerSettings(settings());
      { setSaving(false); setSaved(true); }
      setTimeout(() => setSaved(false), 2000);
      refetch();
    } catch { setSaving(false); }
  }

  return (
    <SubPageContent
      title={t("admin.queueworker_title")}
      description={t("admin.queueworker_desc")}
      action={
        <PageActions actions={[{ label: t("admin.refresh"), icon: MdOutlineRefresh, onClick: refetch }]} />
      }
    >
      <Show when={data()} fallback={<Skeleton />}>
        {(d) => (
          <div class="space-y-6">
            {/* Status cards */}
            <div class="grid grid-cols-2 gap-3">
              <StatCard
                label={t("admin.qw_items")}
                value={d().total}
                accent={d().total > 0}
              />
              <StatCard
                label={t("admin.qw_workers")}
                value={d().active_workers}
                accent={d().active_workers > 0}
              />
            </div>

            {/* Work items by command */}
            <Show when={d().by_command.length > 0}>
              <div class="space-y-2">
                <p class="text-xs font-semibold text-muted uppercase tracking-wider">{t("admin.qw_by_command")}</p>
                <div class="rounded-lg border border-rim overflow-hidden divide-y divide-rim">
                  <For each={d().by_command}>
                    {(row) => (
                      <div class="flex items-center justify-between px-3 py-2 hover:bg-elevated/50 transition-colors">
                        <span class="text-sm font-mono text-txt truncate">{row.cmd || "—"}</span>
                        <span class="text-xs text-muted shrink-0 ml-4">{row.total}</span>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            {/* Settings form */}
            <Card class="p-4 space-y-4">
              <p class="text-sm font-semibold text-txt">{t("admin.qw_settings")}</p>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField
                  label={t("admin.qw_max")}
                  hint={t("admin.qw_max_hint")}
                  value={settings().max_queueworkers}
                  min={4}
                  onChange={(v) => setSetting("max_queueworkers", v)}
                />
                <NumberField
                  label={t("admin.qw_dead")}
                  hint={t("admin.qw_dead_hint")}
                  value={settings().queueworker_max_age}
                  min={120}
                  onChange={(v) => setSetting("queueworker_max_age", v)}
                />
                <NumberField
                  label={t("admin.qw_pause")}
                  hint={t("admin.qw_pause_hint")}
                  value={settings().queue_worker_sleep}
                  min={100}
                  disabled={settings().auto_queue_worker_sleep === 1}
                  onChange={(v) => setSetting("queue_worker_sleep", v)}
                />
                <label class="flex items-start gap-2.5 cursor-pointer select-none pt-5">
                  <input
                    type="checkbox"
                    checked={settings().auto_queue_worker_sleep === 1}
                    onChange={(e) => setSetting("auto_queue_worker_sleep", e.currentTarget.checked ? 1 : 0)}
                    class="mt-0.5 h-4 w-4 rounded border-rim accent-[var(--color-accent)]"
                  />
                  <div>
                    <p class="text-sm text-txt">{t("admin.qw_auto")}</p>
                    <p class="text-xs text-muted">{t("admin.qw_auto_hint")}</p>
                  </div>
                </label>
              </div>

              <div class="flex items-center gap-3 justify-end pt-1">
                <Show when={saved()}>
                  <span class="text-xs text-success-txt">{t("admin.saved")}</span>
                </Show>
                <Button size="sm" onClick={onSave} disabled={saving()}>
                  {saving() ? t("admin.saving") : t("admin.save_settings")}
                </Button>
              </div>
            </Card>

            {/* Jobs table */}
            <Show when={d().jobs.length > 0}>
              <div class="space-y-2">
                <p class="text-xs font-semibold text-muted uppercase tracking-wider">
                  {t("admin.qw_jobs", { n: d().jobs.length })}
                </p>
                <DataTable
                  columns={jobColumns(t)}
                  rows={d().jobs}
                  rowKey={(job) => job.id}
                  class="rounded-lg border border-rim"
                />
              </div>
            </Show>

            <Show when={d().total === 0}>
              <p class="text-sm text-muted text-center py-4">{t("admin.queue_empty")}</p>
            </Show>
          </div>
        )}
      </Show>
    </SubPageContent>
  );
}

function StatCard(props: { label: string; value: number; accent?: boolean }) {
  return (
    <div class={`rounded-lg border p-4 text-center ${props.accent && props.value > 0 ? "border-accent/40 bg-accent/5" : "border-rim bg-surface"}`}>
      <p class={`text-2xl font-bold ${props.accent && props.value > 0 ? "text-accent" : "text-txt"}`}>
        {props.value}
      </p>
      <p class="text-xs text-muted mt-1">{props.label}</p>
    </div>
  );
}

function NumberField(props: {
  label: string;
  hint: string;
  value: number;
  min: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div class="space-y-1">
      <Field label={props.label} hint={props.hint} size="sm">
        <Input
        class="w-full"
        type="number"
        value={props.value}
        min={props.min}
        disabled={props.disabled}
        onInput={(e) => props.onChange(parseInt(e.currentTarget.value) || props.min)}
        />
      </Field>
    </div>
  );
}

function Skeleton() {
  return (
    <div class="space-y-4 animate-pulse">
      <div class="grid grid-cols-2 gap-3">
        <div class="h-20 rounded-lg border border-rim bg-elevated/30" />
        <div class="h-20 rounded-lg border border-rim bg-elevated/30" />
      </div>
      <div class="h-32 rounded-lg border border-rim bg-elevated/30" />
      <div class="h-48 rounded-lg border border-rim bg-elevated/30" />
    </div>
  );
}
