/**
 * DeliveryHealthWidget.tsx
 * How your recent outgoing deliveries fared (dreport — core keeps ~10 days).
 * The widget shows the counts; a click opens the failing sites and why they
 * failed. Hidden until there's something to report.
 */
import { For, Show, createMemo, createSignal } from "solid-js";
import { MdOutlineArrow_back, MdOutlineChevron_right, MdOutlineOpen_in_full } from "solid-icons/md";
import { Button, IconButton } from "@ui/Button";
import { DataTable } from "@ui/DataTable";
import { Spinner } from "@ui/Spinner";
import type { DataTableColumn } from "@utsukta/spa-core/types/ui.types";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { Modal, ModalPanel } from "@ui/Modal";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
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
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data as Health;
}

interface Reason { result: string; count: number; time: string; recips: string[] }
interface Failure { name: string; recip: string; result: string; time: string; mid: string }

async function fetchSite(site: string): Promise<{ site: string; failures: Failure[] }> {
  const res = await apiFetch(`/spa/delivery?site=${encodeURIComponent(site)}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data;
}

/** An AP recipient is an inbox URL on the hub already in the title: keep the path. */
function shortRecip(r: string): string {
  try {
    const u = new URL(r);
    return u.pathname.replace(/\/inbox\/?$/, "") || r;
  } catch {
    return r;
  }
}

export default function DeliveryHealthWidget() {
  const { t, locale } = useI18n();
  const q = useAsyncQuery(() => ({ queryKey: ["delivery-health"], queryFn: fetchHealth }));
  const health = () => q.data;
  const [open, setOpen] = createSignal(false);
  const [site, setSite] = createSignal<string | null>(null);
  const close = () => { setOpen(false); setSite(null); };
  const [failures] = createQueryResource("delivery-site", site, fetchSite);
  // Group a hub's failures by reason: a dead community inbox fails the same
  // way for every post. Rows arrive newest first, so the first one seen is the latest.
  const groups = createMemo(() => {
    const by = new Map<string, Reason>();
    for (const f of failures()?.failures ?? []) {
      const g = by.get(f.result);
      if (g) { g.count++; if (!g.recips.includes(shortRecip(f.name))) g.recips.push(shortRecip(f.name)); }
      else by.set(f.result, { result: f.result, count: 1, time: f.time, recips: [shortRecip(f.name)] });
    }
    return [...by.values()].sort((a, b) => b.count - a.count);
  });
  const columns = (): DataTableColumn<Reason>[] => [
    { key: "result", header: t("widgets.delivery_col_reason"), class: "break-words",
      cell: (g) => (
        <>
          <span class="text-txt">{g.result}</span>
          <span class="block text-xs text-muted line-clamp-3" title={g.recips.join("\n")}>
            {t("widgets.delivery_col_recipient")}: {g.recips.join(", ")}
          </span>
        </>
      ) },
    { key: "count", header: t("widgets.delivery_col_count"), width: 5, class: "tabular-nums text-danger-txt",
      cell: (g) => g.count },
    { key: "time", header: t("widgets.delivery_col_when"), width: 8, class: "tabular-nums text-muted",
      cell: (g) => <time title={g.time}>{formatPostDate(g.time, locale(), "short")}</time> },
  ];
  const counts = () =>
    t("widgets.delivery_counts", { ok: health().ok, pending: health().pending, failed: health().failed });
  // dreport_time is UTC without a zone suffix.
  const since = () => {
    const o = health().oldest;
    return o ? new Date(o.replace(" ", "T") + "Z").toLocaleDateString(locale()) : "";
  };

  return (
    <AsyncBoundary quiet>
    <Show when={health().total}>
      <WidgetShell
        title={t("widgets.delivery_health")}
        actions={
          <IconButton label={t("widgets.delivery_details")} size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <MdOutlineOpen_in_full size={16} />
          </IconButton>
        }
      >
        <p class="px-(--ws-px) py-3 text-sm text-txt tabular-nums">{counts()}</p>
      </WidgetShell>

      <Show when={open()}>
        <Modal onClose={close}>
          <ModalPanel
            size="lg"
            title={site() ?? t("widgets.delivery_health")}
            description={site() ? undefined : t("widgets.delivery_since", { total: health().total, when: since() })}
            onClose={close}
          >
            <div class="max-h-[70vh] overflow-y-auto p-4 space-y-3">
              <Show
                when={site()}
                fallback={
                  <>
                    <p class="text-sm text-txt tabular-nums">{counts()}</p>
                    <Show
                      when={health().sites.length}
                      fallback={<p class="hz-status-ok text-sm text-success-txt">{t("widgets.delivery_all_ok")}</p>}
                    >
                      <h3 class="pt-1 text-xs font-semibold uppercase tracking-wide text-muted">{t("widgets.delivery_failing")}</h3>
                      <ul class="-mx-2 divide-y divide-border">
                        <For each={health().sites}>
                          {(s) => (
                            <li>
                              <button
                                type="button"
                                class="group flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left hover:bg-elevated focus-visible:bg-elevated"
                                onClick={() => setSite(s.site)}
                              >
                                <span class="min-w-0 flex-1">
                                  <span class="hz-status-fail block truncate text-sm font-medium text-txt">{s.site}</span>
                                  <span class="mt-0.5 flex gap-2 text-xs text-muted">
                                    <span class="min-w-0 flex-1 truncate" title={s.last_result}>{s.last_result}</span>
                                    <time class="shrink-0 tabular-nums" title={s.last_time}>
                                      {formatPostDate(s.last_time, locale(), "short")}
                                    </time>
                                  </span>
                                </span>
                                <span class="shrink-0 min-w-8 rounded-full bg-danger-muted px-2 py-0.5 text-center text-xs font-semibold tabular-nums text-danger-txt">
                                  {s.failed}
                                </span>
                                <MdOutlineChevron_right size={16} class="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                              </button>
                            </li>
                          )}
                        </For>
                      </ul>
                    </Show>
                  </>
                }
              >
                <Button variant="ghost" size="sm" onClick={() => setSite(null)}>
                  <MdOutlineArrow_back size={16} /> {t("ui.back")}
                </Button>
                <Show when={!failures.loading} fallback={<Spinner size="md" label={t("ui.loading")} class="mx-auto my-6" />}>
                  <DataTable
                    columns={columns()}
                    rows={groups()}
                    rowKey={(g) => g.result}
                    class="rounded-lg border border-rim"
                  />
                </Show>
              </Show>
            </div>
          </ModalPanel>
        </Modal>
      </Show>
    </Show>
    </AsyncBoundary>
  );
}
