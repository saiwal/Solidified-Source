/**
 * DeliveryHealthWidget.tsx
 * How your recent outgoing deliveries fared (dreport — core keeps ~10 days)
 * and which sites keep failing. Hidden until there's something to report.
 */
import { For, Show } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useI18n } from "@utsukta/spa-core/i18n";
import { WidgetShell } from "@ui/WidgetShell";
import { useAsyncQuery } from "@utsukta/spa-core/lib/query";
import formatPostDate from "@utsukta/spa-core/lib/date";
import AsyncBoundary from "@/shared/views/AsyncBoundary";

interface Health {
  ok: number; pending: number; failed: number; total: number; oldest: string | null;
  sites: { site: string; failed: number; last_result: string; last_time: string }[];
}

async function fetchHealth(): Promise<Health> {
  const res = await apiFetch("/spa/delivery");
  if (!res.ok) throw new Error(`delivery ${res.status}`);
  return (await res.json()).data as Health;
}

export default function DeliveryHealthWidget() {
  const { t, locale } = useI18n();
  const q = useAsyncQuery(() => ({ queryKey: ["delivery-health"], queryFn: fetchHealth }));
  const health = () => q.data;
  // dreport_time is UTC without a zone suffix.
  const since = () => {
    const o = health().oldest;
    return o ? new Date(o.replace(" ", "T") + "Z").toLocaleDateString(locale()) : "";
  };

  return (
    <AsyncBoundary quiet>
    <Show when={health().total}>
      <WidgetShell title={t("widgets.delivery_health")}>
<div class="px-(--ws-px) py-3">
        <p class="text-sm text-txt tabular-nums">
          {t("widgets.delivery_counts", { ok: health().ok, pending: health().pending, failed: health().failed })}
        </p>
        <p class="text-xs text-muted mt-0.5">
          {t("widgets.delivery_since", { total: health().total, when: since() })}
        </p>
        <Show
          when={health().sites.length}
          fallback={<p class="hz-status-ok text-xs text-success-txt mt-1">{t("widgets.delivery_all_ok")}</p>}
        >
          <p class="text-xs text-muted mt-3 mb-1">{t("widgets.delivery_failing")}</p>
          <ul class="space-y-2">
            <For each={health().sites}>
              {(s) => (
                <li class="hz-status-fail text-xs">
                  <div class="flex items-baseline gap-2">
                    <span class="truncate flex-1 text-txt">{s.site}</span>
                    <span class="shrink-0 tabular-nums text-danger-txt">{s.failed}</span>
                  </div>
                  <p class="text-muted line-clamp-2 break-words" title={s.last_result}>
                    {s.last_result} · {formatPostDate(s.last_time, locale(), "short")}
                  </p>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
</WidgetShell>
    </Show>
    </AsyncBoundary>
  );
}
