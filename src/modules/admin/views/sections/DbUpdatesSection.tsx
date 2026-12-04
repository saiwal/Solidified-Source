import { Show } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import SubPageContent from "@/shared/views/SubPageContent";
import { fetchAdminDbUpdates } from "../../api";
import type { DbUpdate } from "../../types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { DataTable } from "@ui/DataTable";
import type { DataTableColumn } from "@utsukta/spa-core/types/ui.types";
import { Card } from "@ui/Card";
import { Badge } from "@ui/Badge";

export default function DbUpdatesSection() {
  const { t } = useI18n();
  const [updates] = createAsyncResource("admin-db-updates", fetchAdminDbUpdates);

  return (
    <SubPageContent title={t("admin.db_title")} description={t("admin.db_desc")}>
		<Card class="p-5 space-y-4">
      <AsyncBoundary fallback={<Skeleton />}><Show when={updates()}>
        {(list) => (
          <div class="space-y-3">
            <p class="text-sm text-muted">{list().length} {t("admin.records")}</p>

            <Show when={list().length === 0}>
              <p class="text-sm text-muted py-4 text-center">{t("admin.no_db_records")}</p>
            </Show>

            <Show when={list().length > 0}>
              <DataTable
                columns={dbColumns(t)}
                rows={list()}
                rowKey={(row) => row.update}
                class="rounded-lg border border-rim"
              />
            </Show>
          </div>
        )}
      </Show></AsyncBoundary>
			</Card>
    </SubPageContent>
  );
}

function dbColumns(t: ReturnType<typeof useI18n>["t"]): DataTableColumn<DbUpdate>[] {
  return [
    { key: "update", header: t("admin.col_update"), class: "font-mono text-xs", cell: (row) => row.update },
    {
      key: "status",
      header: t("admin.col_status"),
      cell: (row) => row.status === "success"
        ? <span class="text-xs text-muted">{t("admin.db_success")}</span>
        : <Badge tone="danger">{t("admin.db_failed")}</Badge>,
    },
  ];
}

function Skeleton() {
  return (
    <div class="space-y-2 animate-pulse">
      <div class="h-4 w-32 rounded bg-elevated" />
      <div class="rounded-lg border border-rim overflow-hidden">
        {Array.from({ length: 5 }, () => (
          <div class="h-8 border-b border-rim bg-elevated/30 last:border-0" />
        ))}
      </div>
    </div>
  );
}
