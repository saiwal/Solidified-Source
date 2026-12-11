// Event card (config: { uri }): one upcoming event with date, time, and
// location. multiInstance. Events outside the calendar feed's upcoming
// window (e.g. past events) show the unavailable hint in edit mode.

import { Show } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { editingWidgets } from "@utsukta/spa-core/store/widget-layout";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdFillEvent } from "solid-icons/md";
import { evTitle } from "../views/calUtils";
import { fetchEvents, type CalEvent } from "../api";
import { Card } from "@ui/Card";
import { WidgetShell } from "@ui/WidgetShell";

function eventDate(ev: CalEvent, locale: string): string {
  const d = new Date(ev.start);
  if (isNaN(d.getTime())) return ev.start;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    ...(ev.allDay ? {} : { timeStyle: "short" }),
  }).format(d);
}

function EditHint(props: { text: string }) {
  return (
    <Show when={editingWidgets()}>
      <Card class="px-(--ws-px) py-3">
        <p class="text-xs text-muted">{props.text}</p>
      </Card>
    </Show>
  );
}

export default function EventCardWidget(props: WidgetProps) {
  const { t, locale } = useI18n();
  const nick = usePageNick();
  const uri = () => String(props.config?.uri ?? "");

  const [event] = createAsyncResource(
    "calendar-event",
    () => (nick() && uri() ? { nick: nick(), uri: uri() } : null),
    async (p) => {
      const events = await fetchEvents(p.nick);
      return events.find((e) => e.uri === p.uri) ?? null;
    },
  );

  return (
    <Show when={uri()} fallback={<EditHint text={t("widgets.not_configured")} />}>

      <AsyncBoundary
        fallback={
          <WidgetShell><div class="p-4 space-y-2 animate-pulse">
            <div class="h-3 bg-elevated rounded w-2/3" />
            <div class="h-3 bg-elevated rounded w-1/2" />
          </div></WidgetShell>
        }
        error={<EditHint text={t("widgets.item_unavailable")} />}
      >
        <Show when={event()} fallback={<EditHint text={t("widgets.item_unavailable")} />}>
          {(ev) => (
            <WidgetShell>
              <div class="hz-ev-ticket px-(--ws-px) py-3 flex items-start gap-2">
                <MdFillEvent size={18} class="text-accent-txt shrink-0 mt-0.5" />
                <div class="min-w-0 flex-1">
                  <p class="hz-ev-title text-sm font-medium text-txt">{evTitle(ev(), "")}</p>
                  <p class="text-xs text-muted mt-0.5">{eventDate(ev(), locale())}</p>
                  <Show when={ev().location}>
                    <p class="text-xs text-muted mt-0.5 truncate">{ev().location}</p>
                  </Show>
                </div>
              </div>
              <a
                href={`/cal/${nick()}`}
                class="block px-(--ws-px) py-2 border-t border-rim text-center text-xs font-medium
                       text-accent-txt hover:bg-elevated transition-colors"
              >
                {t("widgets.view_calendar")}
              </a>
            </WidgetShell>
          )}
        </Show>
      </AsyncBoundary>
    </Show>
  );
}
