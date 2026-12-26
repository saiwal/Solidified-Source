// src/modules/cal/store.ts
//
// Module-level singleton — survives navigation.
// Guard loadCalendar() with events().length === 0 only when the nick hasn't
// changed; a nick change always triggers a fresh fetch.

import { createSignal, untrack } from "solid-js";
import { fetchEvents } from "./api";
import { toast } from "@utsukta/spa-core/store/toast";
import type { CalEvent, CalRange } from "./api";
import { translate } from "@utsukta/spa-core/i18n";

// ── nick ──────────────────────────────────────────────────────────────────────
const [nick, setNick] = createSignal("");
export { nick };

// ── event list ────────────────────────────────────────────────────────────────
const [events, setEvents] = createSignal<CalEvent[]>([]);
const [loading, setLoading] = createSignal(false);
const [error, setError] = createSignal<string | null>(null);
const [loaded, setLoaded] = createSignal(false);

export { events, loading, error };

// ── current range (drives the "month" the user is viewing) ───────────────────
const [range, setRange] = createSignal<CalRange | undefined>(undefined);
export { range };

// ── view + anchor date ────────────────────────────────────────────────────────
// Shared by the header (Month/Week/Day/List switcher) and the content widget
// (period label, prev/next, the grid itself).
export type ViewType = "month" | "week" | "day" | "list";
export const [viewType, setViewType] = createSignal<ViewType>("month");
export const [anchor, setAnchor] = createSignal(new Date());

// ── selected event (detail panel) ────────────────────────────────────────────
const [selectedEvent, setSelectedEvent] = createSignal<CalEvent | null>(null);
export { selectedEvent, setSelectedEvent };

// ── refresh trigger ───────────────────────────────────────────────────────────
// Increment this from the widget after toggling a calendar; CalView tracks it
// and forces a re-fetch so the toggled calendar appears / disappears.
const [calendarRefreshVersion, setCalendarRefreshVersion] = createSignal(0);
export { calendarRefreshVersion };
export function bumpCalendarRefresh() {
  setCalendarRefreshVersion((v) => v + 1);
}

// ── actions ───────────────────────────────────────────────────────────────────

export function resetCal() {
  setEvents([]);
  setError(null);
  setRange(undefined);
  setSelectedEvent(null);
  setLoaded(false);
}

/**
 * Load events for `nickname`, optionally within a date range.
 * Always resets when the nick changes.
 */
export async function loadCalendar(
  nickname: string,
  newRange?: CalRange,
  force = false,
): Promise<void> {
  // Guard reads, not dependencies: callers run this from effects.
  const nickChanged = nickname !== untrack(nick);

  // Avoid re-fetching the same nick + range pair (even when empty)
  if (
    !force &&
    !nickChanged &&
    untrack(() => loaded() && rangesEqual(newRange, range()))
  ) {
    return;
  }

  if (nickChanged) {
    setNick(nickname);
    setEvents([]);
    setSelectedEvent(null);
  }

  setRange(newRange);
  setLoading(true);
  setError(null);

  try {
    const data = await fetchEvents(nickname, newRange);
    setEvents(data);
    setLoaded(true);
  } catch (e) {
    const msg = e instanceof Error ? e.message : translate("ui.load_failed");
    setError(msg);
    toast.error(msg);
  } finally {
    setLoading(false);
  }
}

// ── helpers ───────────────────────────────────────────────────────────────────

function rangesEqual(a?: CalRange, b?: CalRange): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.start === b.start && a.end === b.end;
}

