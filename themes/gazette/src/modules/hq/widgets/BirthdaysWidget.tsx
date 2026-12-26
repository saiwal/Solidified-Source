// Gazette's birthdays: an engagements listing. Shadows
// src/modules/hq/widgets/BirthdaysWidget.tsx (srcShadow) — the fetch is three
// lines, so it's repeated rather than split out. The date is a narrow column
// (day in display serif over the month in small caps, the same .hz-date-badge
// as Upcoming events), the name in serif beside it. Styles: "Engagements"
// in ../../../index.css.
import { For, Show } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import { WidgetShell } from "@ui/WidgetShell";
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

  // A fixed leap year so Feb 29 formats.
  const date = (md: string) => new Date(`2024-${md}T12:00:00`);
  const when = (days: number) =>
    days === 0 ? t("widgets.birthdays_today")
      : new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(days, "day");

  return (
    <AsyncBoundary quiet>
    <Show when={list().length > 0}>
      <WidgetShell title={t("widgets.birthdays")}>
        <ul class="flex flex-col">
          <For each={list()}>
            {(b) => (
              <li class="hz-ev-row">
                <a
                  href={`/chanview?f=&hash=${encodeURIComponent(b.hash)}`}
                  class="px-(--ws-px) py-2.5 flex items-center gap-2.5 hover:bg-elevated transition-colors"
                >
                  <span class="hz-date-badge shrink-0 flex flex-col items-center justify-center w-8 h-9">
                    <span class="hz-date-badge-m">
                      {date(b.date).toLocaleDateString(locale(), { month: "short" })}
                    </span>
                    <span class="hz-date-badge-d">{date(b.date).getDate()}</span>
                  </span>
                  <span class="flex-1 min-w-0">
                    <span class="hz-ev-title block truncate text-txt">{b.name}</span>
                    <span class={["hz-ev-when block text-muted", { "text-accent-txt!": b.days === 0 }]}>
                      {when(b.days)}
                    </span>
                  </span>
                </a>
              </li>
            )}
          </For>
        </ul>
      </WidgetShell>
    </Show>
    </AsyncBoundary>
  );
}
