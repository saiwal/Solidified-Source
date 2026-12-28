import { createMemo, createSignal, For, Show } from "solid-js";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { invalidate } from "@utsukta/spa-core/lib/query-client";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n } from "@utsukta/spa-core/i18n";
import SubPageContent from "@/shared/views/SubPageContent";
import {
  fetchAdminAccounts, adminAccountAction, adminPendingAction,
  fetchAdminServiceClasses, setAccountServiceClass,
} from "../../api";
import type { AccountsQuery, AccountSort, AdminAccount, AdminPendingAccount } from "../../types";
import { Badge } from "@ui/Badge";
import { Button } from "@ui/Button";
import { Card } from "@ui/Card";
import { EmptyState } from "@ui/EmptyState";
import { ErrorState } from "@ui/ErrorState";
import { Select } from "@ui/Field";
import { TabPanel, Tabs } from "@ui/Tabs";
import AccountPanel from "./AccountPanel";
import { AccountBadges, accountsView as view, ago, day, setAccountsView as setView, type AccountsTab, type AccountsView } from "./account-bits";
import {
  BulkBar, countLabel, ListHead, ListSkeleton, ListTools, Pager, ROW_OPEN, rowClass, runEach, SortHeading, sortPatch, TICK, type Sorts,
} from "./admin-list";

/** Ticked rows, of one kind at a time: the two lists have different actions. */
type Picked = { kind: "account" | "pending"; ids: Set<number> };

const SORTS: Sorts<AccountSort> = [
  ["created", "admin.col_created", "desc"],
  ["login", "admin.col_last_login", "desc"],
  ["email", "admin.col_email", "asc"],
  ["class", "admin.col_service_class", "asc"],
  ["expires", "admin.col_expires", "asc"],
];

// Shared by the heading line and the rows, so they line up.
const COLUMNS = "@xl:grid @xl:grid-cols-[minmax(0,1fr)_8rem_7rem] @xl:gap-x-4";

export default function AccountsSection() {
  const { t } = useI18n();
  const [result, { refetch }] = createQueryResource(
    "admin-accounts",
    (): AccountsQuery => {
      const { tab, ...rest } = view();
      return { ...rest, filter: tab === "all" || tab === "pending" ? "" : tab };
    },
    fetchAdminAccounts,
  );
  const [classes] = createQueryResource("admin-service-classes", fetchAdminServiceClasses, { refetchOnWindowFocus: false });

  const [picked, setPicked] = createSignal<Picked>({ kind: "account", ids: new Set() });
  const [busy, setBusy] = createSignal(false);
  const [open, setOpen] = createSignal<AdminAccount | null>(null);

  // The rows stay, dimmed, while the next search or page loads.
  const accounts = () => result()?.data ?? [];
  const pending = () => result()?.pending ?? [];
  const meta = () => result()?.meta;
  const showsPending = () => view().tab === "pending" || (view().tab === "all" && pending().length > 0);

  // Everything that changes which rows are listed; ticks don't outlive them.
  function change(patch: Partial<AccountsView>) {
    setPicked((p) => ({ ...p, ids: new Set() }));
    setView((v) => ({ ...v, page: 0, ...patch }));
  }
  const sortBy = (by: AccountSort) => change(sortPatch(view(), SORTS, by));

  // ── Ticks ──
  const isPicked = (kind: Picked["kind"], id: number) => picked().kind === kind && picked().ids.has(id);
  const pick = (kind: Picked["kind"], ids: number[], on: boolean) =>
    setPicked((p) => {
      const next = new Set(p.kind === kind ? p.ids : []);
      for (const id of ids) on ? next.add(id) : next.delete(id);
      return { kind, ids: next };
    });
  const pickedAccounts = createMemo(() => accounts().filter((a) => isPicked("account", a.account_id)));
  const pickedPending = createMemo(() => pending().filter((r) => isPicked("pending", r.reg_id)));
  const pickedCount = () => pickedAccounts().length + pickedPending().length;
  const others = () => accounts().filter((a) => !a.is_self); // your own can't be ticked
  const allPicked = () => others().length > 0 && others().every((a) => isPicked("account", a.account_id));

  // ── Actions ──
  // Only refused rows stay ticked, ready for another try; those already `there`
  // need no request.
  async function run<T>(
    kind: Picked["kind"], rows: T[], id: (row: T) => number, name: (row: T) => string,
    act: (row: T) => Promise<unknown>, there = (_: T) => false,
  ) {
    setBusy(true);
    const failed = await runEach(rows.filter((r) => !there(r)), name, act);
    setBusy(false);
    pick(kind, rows.filter((r) => !failed.includes(r)).map(id), false);
    refresh();
    return !failed.length;
  }
  function refresh() {
    // Every tab and page of the list, and the other admin pages that count accounts.
    for (const key of ["admin-accounts", "admin-summary", "admin-channels", "admin-service-classes"]) void invalidate([key]);
  }
  const runAccounts = (rows: AdminAccount[], act: (a: AdminAccount) => Promise<unknown>, there?: (a: AdminAccount) => boolean) =>
    run("account", rows, (a) => a.account_id, (a) => a.account_email, act, there);
  const isBlocked = (a: AdminAccount) => Number(a.blocked) > 0;
  const block = (rows: AdminAccount[], on: boolean) =>
    runAccounts(rows, (a) => adminAccountAction(a.account_id, on ? "block" : "unblock"), (a) => isBlocked(a) === on);

  function decide(rows: AdminPendingAccount[], action: "approve" | "deny") {
    if (action === "deny" && !confirm(t("admin.acc_deny_confirm", { names: rows.map((r) => r.reg_email).join(", ") }))) return;
    void run("pending", rows, (r) => r.reg_id, (r) => r.reg_email, (r) => adminPendingAction(r.reg_id, action));
  }
  async function blockOpen(a: AdminAccount) {
    if (await block([a], !isBlocked(a))) setOpen((o) => o && { ...o, blocked: !isBlocked(a) });
  }
  async function deleteOpen(a: AdminAccount) {
    const question = a.channel_list.length
      ? t("admin.acc_delete_confirm", { email: a.account_email, channels: a.channel_list.map((c) => c.name).join(", ") })
      : t("admin.delete_confirm");
    if (confirm(question) && (await runAccounts([a], (x) => adminAccountAction(x.account_id, "delete")))) setOpen(null);
  }

  // Built once: see countLabel.
  const tab = (value: Exclude<AccountsTab, "pending">, label: () => string) => ({ value, label: countLabel(label, () => meta()?.counts[value]) });
  const tabs = [
    tab("all", () => t("admin.acc_all")),
    { value: "pending" as const, label: <span>{t("admin.acc_pending")}</span>, get count() { return meta()?.counts.pending; } },
    tab("blocked", () => t("admin.stat_blocked")),
    tab("expires", () => t("admin.col_expires")),
    tab("admin", () => t("admin.acc_admins")),
  ];

  return (
    <SubPageContent title={t("admin.accounts_title")} description={t("admin.accounts_desc")} wide>
      <Card class="hz-admin-list p-4 space-y-4">
        <ListTools
          view={view()}
          sorts={SORTS}
          searchLabel={t("admin.acc_search")}
          onSearch={(search) => change({ search })}
          onSort={sortBy}
        />

        <Tabs
          id="accounts"
          variant="underline"
          label={t("admin.accounts_title")}
          value={view().tab}
          onChange={(value) => change({ tab: value })}
          items={tabs}
        />

        <TabPanel tabs="accounts" value={view().tab} class="@container space-y-6">
          <Show
            when={result()}
            fallback={
              <Show when={result.error} fallback={<ListSkeleton />}>
                {(e) => <ErrorState message={t("ui.load_failed")} detail={e().message} retry={refetch} retryLabel={t("ui.retry")} />}
              </Show>
            }
          >
            <Show when={showsPending()}>
              <section class={`space-y-2 transition-opacity ${result.loading ? "opacity-60" : ""}`}>
                <Show when={view().tab === "all"}>
                  <h3 class="text-sm font-semibold text-txt">{t("admin.stat_pending")}</h3>
                </Show>
                <Show when={pending().length} fallback={<EmptyState size="sm">{t("admin.acc_no_pending")}</EmptyState>}>
                  <ul class="space-y-2">
                    <For each={pending()}>
                      {(reg) => (
                        <PendingRow
                          reg={reg}
                          picked={isPicked("pending", reg.reg_id)}
                          busy={busy()}
                          onPick={(on) => pick("pending", [reg.reg_id], on)}
                          onDecide={(action) => decide([reg], action)}
                        />
                      )}
                    </For>
                  </ul>
                </Show>
              </section>
            </Show>

            <Show when={view().tab !== "pending"}>
              <section class={`transition-opacity ${result.loading ? "opacity-60" : ""}`}>
                <Show
                  when={accounts().length}
                  fallback={<EmptyState size="sm">{view().search || view().tab !== "all" ? t("admin.acc_no_match") : t("admin.acc_none")}</EmptyState>}
                >
                  <ListHead
                    checked={allPicked()}
                    disabled={!others().length}
                    onPick={(on) => pick("account", others().map((a) => a.account_id), on)}
                    wide="@xl:hidden"
                  >
                    <div class={`hidden min-w-0 flex-1 ${COLUMNS}`}>
                      <SortHeading view={view()} by="email" label={t("admin.col_email")} onSort={sortBy} />
                      <SortHeading view={view()} by="login" label={t("admin.col_last_login")} onSort={sortBy} />
                      <SortHeading view={view()} by="created" label={t("admin.col_created")} onSort={sortBy} />
                    </div>
                  </ListHead>
                  <ul class="divide-y divide-rim/50">
                    <For each={accounts()}>
                      {(account) => (
                        <AccountRow
                          account={account}
                          picked={isPicked("account", account.account_id)}
                          onPick={(on) => pick("account", [account.account_id], on)}
                          onOpen={() => setOpen(account)}
                        />
                      )}
                    </For>
                  </ul>
                </Show>
              </section>

              <Pager meta={meta()} onPage={(page) => change({ page })} />
            </Show>
          </Show>
        </TabPanel>

        <BulkBar count={pickedCount()} onClear={() => setPicked((p) => ({ ...p, ids: new Set() }))}>
          <Show when={pickedPending().length}>
            <Button size="sm" disabled={busy()} onClick={() => decide(pickedPending(), "approve")}>{t("admin.acc_approve")}</Button>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => decide(pickedPending(), "deny")}>{t("admin.acc_deny")}</Button>
          </Show>
          <Show when={pickedAccounts().some((a) => !isBlocked(a))}>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => void block(pickedAccounts(), true)}>{t("admin.block")}</Button>
          </Show>
          <Show when={pickedAccounts().some(isBlocked)}>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => void block(pickedAccounts(), false)}>{t("admin.unblock")}</Button>
          </Show>
          <Show when={pickedAccounts().length && classes()?.classes.length}>
            <Select
              size="sm"
              class="max-w-44"
              aria-label={t("admin.acc_set_class")}
              disabled={busy()}
              onChange={(e) => {
                const name = e.currentTarget.value;
                e.currentTarget.selectedIndex = 0;
                void runAccounts(pickedAccounts(), (a) => setAccountServiceClass(a.account_id, name));
              }}
            >
              <option selected disabled>{t("admin.acc_set_class")}</option>
              <option value="">{t("admin.unrestricted_label")}</option>
              <For each={classes()?.classes}>{(c) => <option value={c.name}>{c.name}</option>}</For>
            </Select>
          </Show>
        </BulkBar>
      </Card>

      <Show when={open()}>
        {(account) => (
          <AccountPanel
            account={account()}
            classes={classes()?.classes ?? []}
            busy={busy()}
            onBlock={() => void blockOpen(account())}
            onDelete={() => void deleteOpen(account())}
            onClose={() => setOpen(null)}
            onSaved={() => { toast.success(t("admin.acc_done", { names: account().account_email })); setOpen(null); refresh(); }}
          />
        )}
      </Show>
    </SubPageContent>
  );
}

function AccountRow(props: { account: AdminAccount; picked: boolean; onPick: (on: boolean) => void; onOpen: () => void }) {
  const { t, locale } = useI18n();
  return (
    <li class={rowClass(props.picked)}>
      <input
        type="checkbox"
        class={TICK}
        checked={props.picked}
        disabled={props.account.is_self}
        aria-label={t("admin.acc_select", { name: props.account.account_email })}
        onChange={(e) => props.onPick(e.currentTarget.checked)}
      />
      <div class={`min-w-0 flex-1 space-y-1 @xl:space-y-0 ${COLUMNS}`}>
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              data-open
              class={`${ROW_OPEN} @xl:truncate`}
              title={props.account.account_email}
              onClick={() => props.onOpen()}
            >
              {props.account.account_email}
            </button>
            <AccountBadges account={props.account} />
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
            <For each={props.account.channel_list} fallback={t("admin.acc_no_channels")}>
              {(ch) => (
                <a href={`/channel/${ch.address}`} title={`@${ch.address}`} class="relative z-10 max-w-full truncate text-accent-txt hover:underline">
                  {ch.name}
                </a>
              )}
            </For>
          </div>
        </div>
        <div class="flex flex-wrap gap-x-4 text-xs text-muted tabular-nums @xl:contents">
          <span><span class="@xl:hidden">{t("admin.col_last_login")} </span>{ago(props.account.account_lastlog, locale()) || t("admin.acc_never")}</span>
          <span><span class="@xl:hidden">{t("admin.col_created")} </span>{day(props.account.account_created, locale())}</span>
        </div>
      </div>
    </li>
  );
}

function PendingRow(props: {
  reg: AdminPendingAccount;
  picked: boolean;
  busy: boolean;
  onPick: (on: boolean) => void;
  onDecide: (action: "approve" | "deny") => void;
}) {
  const { t, locale } = useI18n();
  return (
    <li class="hz-item hz-admin-pending flex items-start gap-3 rounded-xl bg-elevated/40 p-3">
      <input
        type="checkbox"
        class={TICK}
        checked={props.picked}
        aria-label={t("admin.acc_select", { name: props.reg.reg_email })}
        onChange={(e) => props.onPick(e.currentTarget.checked)}
      />
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
        <div class="min-w-0 flex-1 basis-56 space-y-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="text-sm font-medium text-txt wrap-anywhere">{props.reg.reg_email}</span>
            <Show when={props.reg.unverified}><Badge size="sm" tone="warning">{t("admin.acc_unverified")}</Badge></Show>
            <Show when={props.reg.expired}><Badge size="sm" tone="danger">{t("admin.stat_expired")}</Badge></Show>
          </div>
          <Show when={props.reg.msg}>
            <p class="max-w-prose whitespace-pre-wrap text-sm text-txt wrap-anywhere">{props.reg.msg}</p>
          </Show>
          <p class="flex flex-wrap gap-x-4 text-xs text-muted">
            <span>{t("admin.acc_requested")} {ago(props.reg.reg_created, locale())}</span>
            <Show when={props.reg.reg_atip}><span class="wrap-anywhere">IP {props.reg.reg_atip}</span></Show>
          </p>
        </div>
        <div class="flex grow gap-2 sm:grow-0">
          <Button class="flex-1" disabled={props.busy} onClick={() => props.onDecide("approve")}>{t("admin.acc_approve")}</Button>
          <Button class="flex-1" variant="ghost" disabled={props.busy} onClick={() => props.onDecide("deny")}>{t("admin.acc_deny")}</Button>
        </div>
      </div>
    </li>
  );
}
