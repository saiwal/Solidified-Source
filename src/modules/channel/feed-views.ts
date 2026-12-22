// Which layouts the channel.feed widget includes (config.views, picked by the
// page owner) and which of them to show. Check: feed-views.test.ts
import type { ViewMode } from "@/shared/stream/types";

/** Every layout, in the order the switcher and the settings form show them. */
export const FEED_VIEWS: ViewMode[] = ["feed", "masonry", "list", "timeline", "newspaper", "scrapbook"];

/** What a widget nobody configured offers. */
const DEFAULT_FEED_VIEWS: ViewMode[] = ["feed", "masonry", "list", "timeline"];

export function includedViews(config: Record<string, unknown> | undefined): ViewMode[] {
  const raw = config?.views;
  const picked = Array.isArray(raw) ? FEED_VIEWS.filter((v) => raw.includes(v)) : [];
  return picked.length ? picked : DEFAULT_FEED_VIEWS;
}

/** The viewer's remembered layout if this channel includes it, else the first
 * included one. The remembered one is shared by all channels, so it is never
 * overwritten here. */
export function activeView(remembered: ViewMode, included: ViewMode[]): ViewMode {
  return included.includes(remembered) ? remembered : included[0];
}
