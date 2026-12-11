import { For, Show, createMemo, createSignal } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdFillLocation_on, MdFillOpen_in_new, MdOutlineCalendar_today } from "solid-icons/md";
import DOMPurify from "dompurify";
import type { CalEvent } from "../api";
import { isoDateStr, localDay, fmtEventRange, evTitle } from "./calUtils";
import CategoryChips from "./CategoryChips";
import { bbcodeDisplay } from "@utsukta/spa-core/lib/renderBody";
import { Motion, slideDown } from "@/shared/views/anim";

import { cardClass } from "@ui/Card";
interface Props {
  events: CalEvent[];
}

function fmtMarginMonth(dateStr: string, locale: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString(locale, { weekday: "short", month: "short" });
}

function fmtDateHeader(dateStr: string, locale: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export default function ListView(props: Props) {
  const { t, locale } = useI18n();
  const [expandedId, setExpandedId] = createSignal<number | null>(null);

  const todayStr = isoDateStr(new Date());

  const grouped = createMemo(() => {
    const map = new Map<string, CalEvent[]>();
    const sorted = [...props.events].sort((a, b) => a.start.localeCompare(b.start));
    for (const ev of sorted) {
      const day = ev.allDay ? ev.start.slice(0, 10) : localDay(ev.start);
      if (!map.has(day)) map.set(day, []);
      map.get(day)!.push(ev);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  });

  return (
    // hz-whatson*: hooks for overlay themes (gazette's What's On column).
    <div class="hz-whatson space-y-6">
      <Show
        when={grouped().length > 0}
        fallback={
          <div class="flex flex-col items-center py-16 text-center gap-3">
            <MdOutlineCalendar_today class="w-10 h-10 text-muted/40" />
            <p class="text-sm text-muted">{t("calendar.no_upcoming_events")}</p>
          </div>
        }
      >
        <For each={grouped()}>
          {([dateStr, evs]) => (
            // One panel per day (readable over a wallpaper). overflow-clip, not
            // -hidden: hidden makes the section a scroll box and kills the
            // sticky date header.
            <section class={`hz-whatson-day ${cardClass()} overflow-clip p-1`} data-when={dateStr === todayStr ? "today" : dateStr < todayStr ? "past" : undefined}>
              <h3 class={`hz-whatson-date sticky top-0 z-10 bg-surface px-3 py-1.5 text-sm font-semibold ${
                dateStr === todayStr ? "text-accent-txt" : dateStr < todayStr ? "text-muted" : "text-txt"
              }`}>
                <span class="hz-whatson-full">
                  {dateStr === todayStr ? `${t("calendar.today")}, ` : ""}{fmtDateHeader(dateStr, locale())}
                </span>
                {/* Hidden here; gazette sets the date as a margin figure over the month. */}
                <span class="hz-whatson-dnum hidden" aria-hidden="true">{Number(dateStr.slice(8))}</span>
                <span class="hz-whatson-mon hidden" aria-hidden="true">{fmtMarginMonth(dateStr, locale())}</span>
              </h3>

              <div class="space-y-0.5">
                <For each={evs}>
                  {(ev) => {
                    const isPast = new Date(ev.end ?? ev.start).getTime() < Date.now();
                    const open = () => expandedId() === ev.id;
                    return (
                      <div class={`rounded-xl transition-colors ${open() ? "bg-elevated/60" : "hover:bg-elevated/40"}`}>
                        <button
                          type="button"
                          aria-expanded={(open()) ? "true" : "false"}
                          onClick={() => setExpandedId(p => p === ev.id ? null : ev.id)}
                          class="hz-whatson-ev w-full text-left px-3 py-2 flex items-start gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <span
                            class="hz-whatson-dot mt-1.5 w-2 h-2 rounded-full shrink-0 bg-accent"
                            style={ev.calendarColor ? { background: ev.calendarColor } : undefined}
                          />
                          <span class="hz-whatson-text min-w-0 flex-1">
                            <span class={`hz-whatson-title block text-sm font-medium truncate ${isPast ? "text-muted" : open() ? "text-accent-txt" : "text-txt"}`}>
                              {evTitle(ev, t("calendar.no_title"))}
                            </span>
                            <span class="hz-whatson-time block text-xs text-muted mt-0.5 tabular-nums">
                              {fmtEventRange(ev, locale(), t("calendar.all_day"))}
                            </span>
                            <Show when={ev.location}>
                              <span class="hz-whatson-loc flex items-center gap-1 text-xs text-muted mt-0.5">
                                <MdFillLocation_on size={12} class="shrink-0" />
                                <span class="truncate">{ev.location}</span>
                              </span>
                            </Show>
                          </span>
                        </button>

                        <Show when={open()}>
                          <EventDetailPanel event={ev} />
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </div>
            </section>
          )}
        </For>
      </Show>
    </div>
  );
}

function EventDetailPanel(props: { event: CalEvent }) {
  const ev = props.event;
  const { t } = useI18n();
  const sanitized = () => ev.description ? DOMPurify.sanitize(bbcodeDisplay(ev.description)) : "";

  return (
    <Motion.div {...slideDown} class="pl-8 pr-3 pb-3 space-y-2">
      <Show when={sanitized()}>
        <div class="text-sm text-txt leading-relaxed prose prose-sm max-w-prose" innerHTML={sanitized()} />
      </Show>
      <CategoryChips categories={ev.categories} />
      <Show when={ev.plink}>
        <a
          href={ev.plink}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 text-xs text-accent-txt hover:underline"
        >
          <MdFillOpen_in_new size={12} />
          {t("calendar.view_source")}
        </a>
      </Show>
    </Motion.div>
  );
}
