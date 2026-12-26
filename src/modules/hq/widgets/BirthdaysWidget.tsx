/**
 * BirthdaysWidget.tsx
 * Connections with a birthday in the next 30 days (abook_dob — only set when
 * their profile shares a dob with you). Core makes calendar events for these
 * just 7–14 days out; this looks a month ahead. Hidden when there are none.
 */
import { For, Show } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import { WidgetShell } from "@ui/WidgetShell";
import { Avatar } from "@ui/Avatar";
import { ListRow } from "@ui/ListRow";
import { useAsyncQuery } from "@utsukta/spa-core/lib/query";
import AsyncBoundary from "@/shared/views/AsyncBoundary";

interface Birthday { id: number; hash: string; name: string; photo: string; addr: string; date: string; days: number }

async function fetchBirthdays(): Promise<Birthday[]> {
  const res = await apiFetch("/spa/connections/birthdays");
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data as Birthday[];
}

export default function BirthdaysWidget() {
  const { t, locale } = useI18n();
  const q = useAsyncQuery(() => ({ queryKey: ["birthdays"], queryFn: fetchBirthdays }));
  const list = () => q.data;

  // "05-14" → "14 May"; a fixed leap year so Feb 29 formats.
  const day = (md: string) =>
    new Date(`2024-${md}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" });
  const when = (days: number) =>
    days === 0 ? t("widgets.birthdays_today")
      : new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(days, "day");

  return (
    <AsyncBoundary quiet>
    <Show when={list().length > 0}>
      <WidgetShell title={t("widgets.birthdays")}>
<div class="px-(--ws-px) py-3">
        <For each={list()}>
          {(b) => (
            <ListRow
              href={`/chanview?f=&hash=${encodeURIComponent(b.hash)}`}
              leading={<Avatar src={b.photo} name={b.name} size={8} />}
              title={b.name}
              meta={`${day(b.date)} · ${when(b.days)}`}
              class={b.days === 0 ? "text-accent-txt" : undefined}
            />
          )}
        </For>
      </div>
</WidgetShell>
    </Show>
    </AsyncBoundary>
  );
}
