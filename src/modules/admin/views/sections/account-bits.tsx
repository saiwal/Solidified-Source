// Shared by the Accounts and Channels lists and their panels. Hub dates are UTC
// without saying so; its null date (0001-01-01) means "never".
import { createSignal, Show } from "solid-js";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Badge } from "@ui/Badge";
import type { AccountsQuery, AdminAccount } from "../../types";

export type AccountsTab = "all" | "pending" | "blocked" | "expires" | "admin";
export type AccountsView = Omit<AccountsQuery, "filter"> & { tab: AccountsTab };
// Outside the component, so opening a channel from the list and coming back
// finds the same search, order and page — and a channel can link to its account.
export const [accountsView, setAccountsView] = createSignal<AccountsView>({ tab: "all", search: "", sort: "created", dir: "desc", page: 0 });

const isSet = (s: string) => !!s && !s.startsWith("0001-01-01");
const iso = (s: string) => s.replace(" ", "T");

/** "2 days ago"; "" for never. */
export const ago = (s: string, locale: string) => (isSet(s) ? formatPostDate(iso(s), locale) : "");

/** A calendar day, in UTC: what the expiry field sets, whatever the zone here. */
export const day = (s: string, locale: string) =>
  isSet(s) ? new Date(iso(s) + "Z").toLocaleDateString(locale, { dateStyle: "medium", timeZone: "UTC" }) : "—";

/** For <input type="date">. */
export const dateInput = (s: string) => (isSet(s) ? s.slice(0, 10) : "");

/** Only what is out of the ordinary about an account. */
export function AccountBadges(props: { account: AdminAccount }) {
  const { t, locale } = useI18n();
  return (
    <>
      <Show when={props.account.is_self}><Badge size="sm" tone="accent">{t("admin.acc_you")}</Badge></Show>
      <Show when={props.account.is_admin}><Badge size="sm">{t("admin.acc_admin")}</Badge></Show>
      <Show when={Number(props.account.blocked) > 0}><Badge size="sm" tone="danger">{t("admin.blocked_badge")}</Badge></Show>
      <Show when={props.account.account_service_class}><Badge size="sm">{props.account.account_service_class}</Badge></Show>
      <Show
        when={props.account.expired}
        fallback={
          <Show when={isSet(props.account.account_expires)}>
            <Badge size="sm" tone="warning">
              {t("admin.acc_expires_on", { date: day(props.account.account_expires, locale()) })}
            </Badge>
          </Show>
        }
      >
        <Badge size="sm" tone="danger">{t("admin.stat_expired")}</Badge>
      </Show>
    </>
  );
}
