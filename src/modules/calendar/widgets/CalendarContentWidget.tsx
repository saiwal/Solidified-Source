import { createSignal, createMemo, Show, For, Switch, Match, createEffect } from "solid-js";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdFillChevron_left, MdFillChevron_right } from "solid-icons/md";
import {
  events, loading, loadCalendar, calendarRefreshVersion,
  viewType, anchor, setAnchor, type ViewType,
} from "../store";
import type { CalEvent, CalRange } from "../api";
import DayDetailModal from "../views/DayDetailModal";
import MonthView from "../views/MonthView";
import WeekView from "../views/WeekView";
import DayView from "../views/DayView";
import ListView from "../views/ListView";
import { isoDateStr, startOfWeek, addDays, eventOnDay } from "../views/calUtils";
import { SkeletonRows } from "@/shared/views/ui";
import { Motion, fade } from "@/shared/views/anim";
import { Button, IconButton } from "@ui/Button";

import { cardClass } from "@ui/Card";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
import { fitVars } from "@/shared/lib/fit-vars";
function rangeForView(view: ViewType, anchor: Date): CalRange {
  if (view === "list") {
    const now = new Date();
    const oneYearOut = new Date(now);
    oneYearOut.setFullYear(oneYearOut.getFullYear() + 1);
    return { start: isoDateStr(now), end: isoDateStr(oneYearOut) };
  }
  // Grid views fetch every visible cell (a month grid shows the neighbouring
  // months' days too) plus a day either side: the server reads these bare dates
  // as UTC midnight, so without the pad a viewer east/west of UTC loses events
  // near the edges. The views filter by local day, so the extra rows are inert.
  const mondayStart = isFeatureEnabled("cal_first_day");
  let s: Date, e: Date;
  if (view === "month") {
    s = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1), mondayStart);
    e = addDays(startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0), mondayStart), 7);
  } else if (view === "week") {
    s = startOfWeek(anchor, mondayStart);
    e = addDays(s, 7);
  } else {
    s = anchor;
    e = addDays(anchor, 1);
  }
  return { start: isoDateStr(addDays(s, -1)), end: isoDateStr(addDays(e, 1)) };
}

export default function CalendarContentWidget() {
  const nick = usePageNick();
  const { t, locale } = useI18n();

  const [activeDay, setActiveDay] = createSignal<string | null>(null);

  const fetchRange = createMemo(() => rangeForView(viewType(), anchor()));

  createEffect(() => ({ version: calendarRefreshVersion(), n: nick(), r: fetchRange() }), ({ version, n, r }) => {
    if (!n) return;
    loadCalendar(n, r, version > 0);
  });

  // The "calendar" keys (keymap.json): [ ] step the period (taking those keys
  // from the page tabs here), t today; T is the tasks box (data-key). New
  // event (n) is the universal page key.
  useShortcuts("calendar", () => (viewType() !== "list" ? {
    "calendar.previous": () => { navigate(-1); },
    "calendar.next": () => { navigate(1); },
    "calendar.today": () => { setAnchor(new Date()); },
  } : {}));

  function navigate(dir: -1 | 1) {
    setAnchor(d => {
      const nd = new Date(d);
      if (viewType() === "month") nd.setMonth(nd.getMonth() + dir);
      else if (viewType() === "week") nd.setDate(nd.getDate() + dir * 7);
      else nd.setDate(nd.getDate() + dir);
      return nd;
    });
  }

  const periodLabel = createMemo(() => {
    const d = anchor();
    const v = viewType();
    if (v === "month")
      return new Date(d.getFullYear(), d.getMonth(), 1)
        .toLocaleDateString(locale(), { month: "long", year: "numeric" });
    if (v === "week") {
      const s = startOfWeek(d, isFeatureEnabled("cal_first_day"));
      const e = addDays(s, 6);
      return `${s.toLocaleDateString(locale(), { month: "short", day: "numeric" })} – ${e.toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" })}`;
    }
    if (v === "list") return t("calendar.upcoming_events") as string;
    return d.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  });

  function refreshCurrent() {
    const n = nick();
    if (n) loadCalendar(n, fetchRange(), true);
  }

  // Category filter. Applied client-side: the range's events are already loaded, so
  // filtering here is instant and needs no refetch. (Cal.php also accepts ?cat= for
  // API consumers that want the server to narrow it.)
  const [catFilter, setCatFilter] = createSignal<string | null>(null);

  const allCategories = createMemo<string[]>(() => {
    const seen = new Set<string>();
    for (const ev of events()) for (const c of ev.categories ?? []) seen.add(c);
    return [...seen].sort((a, b) => a.localeCompare(b));
  });

  const visibleEvents = createMemo<CalEvent[]>(() => {
    const c = catFilter();
    return c ? events().filter(ev => ev.categories?.includes(c)) : events();
  });

  // Drop a filter that the newly loaded range has no events for, so the calendar
  // never looks empty because of a stale selection.
  createEffect(() => [catFilter(), allCategories()] as const, ([c, all]) => {
    if (c && !all.includes(c)) setCatFilter(null);
  });

  // The grid's range includes the neighbouring months' days; the list doesn't.
  const monthEvents = createMemo<CalEvent[]>(() => {
    const y = anchor().getFullYear(), m = anchor().getMonth();
    const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => isoDateStr(new Date(y, m, i + 1)));
    return visibleEvents().filter(ev => days.some(d => eventOnDay(ev, d)));
  });

  const activeDayEvs = createMemo<CalEvent[]>(() => {
    const d = activeDay();
    if (!d) return [];
    return visibleEvents().filter(ev => eventOnDay(ev, d));
  });

  // The time grids scroll inside a window-sized box, so "scroll to 7am" has
  // something to scroll and the day headers stay put.
  // Panel (readable over a wallpaper); week/day scroll inside it.
  const gridBox = `${cardClass()} overflow-hidden h-[calc(100dvh-15rem-var(--hz-frame))] min-h-[26rem]`;

  return (
    <div class="flex flex-col gap-4 max-w-5xl mx-auto">
      {/* Period + navigation */}
      <div class="flex items-center gap-1 flex-wrap">
        <h2 class="hz-cal-period text-base font-semibold text-txt mr-auto tabular-nums" style={fitVars(periodLabel())}>{periodLabel()}</h2>
        <Show when={viewType() !== "list"}>
          <IconButton label={t("calendar.previous")} onClick={() => navigate(-1)}>
            <MdFillChevron_left size={20} />
          </IconButton>
          <Button variant="ghost" size="sm" onClick={() => setAnchor(new Date())}>
            {t("calendar.today")}
          </Button>
          <IconButton label={t("calendar.next")} onClick={() => navigate(1)}>
            <MdFillChevron_right size={20} />
          </IconButton>
        </Show>
      </div>

      {/* Category filter — only when the loaded range actually has categories */}
      <Show when={allCategories().length > 0}>
        <div class="flex items-center gap-1 flex-wrap -mt-2">
          <For each={allCategories()}>
            {(cat) => (
              <Button
                variant="ghost"
                size="sm"
                pressed={catFilter() === cat}
                onClick={() => setCatFilter((c) => (c === cat ? null : cat))}
              >
                {cat}
              </Button>
            )}
          </For>
        </div>
      </Show>

      <Show when={viewType()} keyed>
        {(v) => (
          <Motion.div {...fade}>
            <Switch>
              <Match when={v === "month"}>
                {/* overflow-clip, not -hidden: keeps the weekday header sticky. */}
                <div class={`${cardClass()} overflow-clip`}>
                  <MonthView
                    year={anchor().getFullYear()}
                    month={anchor().getMonth() + 1}
                    events={visibleEvents()}
                    onDayClick={setActiveDay}
                  />
                </div>
                {/* The grid only shows dots on a phone (see MonthView). */}
                <Show when={monthEvents().length > 0}>
                  <div class="sm:hidden mt-4">
                    <ListView events={monthEvents()} />
                  </div>
                </Show>
              </Match>
              <Match when={v === "week"}>
                <div class={gridBox}>
                  <WeekView anchor={anchor()} events={visibleEvents()} onDayClick={setActiveDay} />
                </div>
              </Match>
              <Match when={v === "day"}>
                <div class={gridBox}>
                  <DayView date={anchor()} events={visibleEvents()} onDayClick={setActiveDay} />
                </div>
              </Match>
              <Match when={v === "list"}>
                <Show when={!loading() || events().length > 0} fallback={<SkeletonRows count={6} />}>
                  <ListView events={visibleEvents()} />
                </Show>
              </Match>
            </Switch>
          </Motion.div>
        )}
      </Show>

      <Show when={activeDay()}>
        <DayDetailModal
          date={activeDay()!}
          events={activeDayEvs()}
          onClose={() => setActiveDay(null)}
          onEventCreated={refreshCurrent}
          onEventEdited={refreshCurrent}
          onEventDeleted={refreshCurrent}
        />
      </Show>
    </div>
  );
}
