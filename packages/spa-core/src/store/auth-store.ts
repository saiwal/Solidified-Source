import { createResource } from "../lib/resource";
import { applyTypography, FONT_FAMILY_IDS, type FontSize, type FontFamily } from "../lib/typography";
import { initBackground, type BgFit } from "../lib/background";
import { initTheme } from "../lib/useTheme";
import { applyCornerRadius, type CornerRadius } from "../lib/corner-radius";
import { applyWidgetShell } from "../lib/widget-shell";
import { applyGlass } from "../lib/glass";
import { initWidgetLayout } from "./widget-layout";
import { initWidgetTemplates } from "./widget-templates";
import { initNavOrder } from "./nav-order";
import { initKeymapPrefs } from "../lib/shortcuts";
import { initNsfwWords } from "./nsfw-settings";
import { initDisabledFrontendModules } from "./disabled-frontend-modules";
import { THEMES, type ThemeId } from "../types/theme.types";
import { setMyAddress } from "../lib/zid";
import { setBbcodeContext } from "../lib/renderBody";
import { setScrollStyle } from "./scroll-style";
import { setPostHeight } from "./post-height";
import { setCommentOrder } from "./comment-order";
import { setThreadMode } from "./thread-mode";
import { setEmojiAsImages } from "./emoji-as-images";
import { setReplyMention } from "./reply-mention";

export type AuthState = {
  isLocal: boolean; // true = native logged-in user
  isRemote: boolean; // true = OWA/remote-authenticated visitor
  isLoggedIn: boolean; // true = any authenticated user (local or remote)
  isAdmin: boolean; // true = is administrator
  nick: string; // channel nick, "" if anonymous
  hash: string; // channel_hash — shared by all clones, "" if not local
  observerHash: string; // a remote visitor's own xchan hash, "" otherwise
  uid: number; // local channel id, 0 for visitors/anonymous
  pageSize: number;
	updateInterval: number;
  // pconfig system/notifications_count_limit — core LIMITs every notification
  // count query at this, so a saturated badge must read "<limit - 1>+" rather
  // than claim a precision the query never had. Default 100 (Sse_bs.php:47).
  notifyCountLimit: number;
  // pconfig system/invert_notifications_order — core applies it in SQL
  // (Sse_bs::$direction); the client only has to not re-sort against it.
  notifyInvertOrder: boolean;
  features: Record<string, boolean>;
  localOnlyPostsEnabled: boolean; // Settings → Privacy opt-in for undelivered "wall only" posts
  postFooter: string; // pconfig spa/post_footer — added to the channel's own new posts
  // pconfig system/page_mimetype — the channel's default format for new
  // webpages and blocks (Webpages.php:134, Blocks.php:84). '' = bbcode.
  pageMimetype: string;
  // site config system/feed_contacts — RSS connections allowed on this hub.
  feedContacts: boolean;
  /** pconfig spa/inbox_rules — auto-filing rules for the inbox. Rides the boot
   *  payload like widget_layout does; see Concerns/FilesByRules.php. */
  inboxRules: InboxRule[];
  // spa/composer_mode, spa/post_mode — own pref, else hub default; "" = neither.
  composerMode: string;
  postMode: string;
};

export type InboxRule = {
  id: string;
  name: string;
  folder: string;
  /** A message-filter DSL expression, compiled by lib/filter-dsl.ts. */
  expr: string;
  enabled: boolean;
};

const ANONYMOUS: AuthState = {
  isLocal: false,
  isRemote: false,
  isLoggedIn: false,
  isAdmin: false,
  nick: "",
  hash: "",
  observerHash: "",
  uid: 0,
  pageSize: 10,
	updateInterval: 60,
  notifyCountLimit: 100,
  notifyInvertOrder: false,
  features: {},
  localOnlyPostsEnabled: false,
  postFooter: "",
  pageMimetype: "",
  feedContacts: false,
  inboxRules: [],
  composerMode: "",
  postMode: "",
};

/** Stored as a JSON string in pconfig; a malformed blob must not break boot. */
function parseInboxRules(raw: unknown): InboxRule[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? (list as InboxRule[]) : [];
  } catch {
    return [];
  }
}

function channelNickFromUrl(): string {
  const parts = window.location.pathname.split("/").filter(Boolean);
  return parts[0] === "channel" && parts[1] ? parts[1] : "";
}

async function fetchAuthState(): Promise<AuthState> {
  const urlNick = channelNickFromUrl();
  const url = urlNick ? `/spa/pconfig?channel=${encodeURIComponent(urlNick)}` : "/spa/pconfig";
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) return ANONYMOUS;
  const json = await res.json();
  if (json.error) return ANONYMOUS;
  const data = json.data ?? {};

  const isAdmin = data.is_admin ?? false;
  const nick = data.channel ?? "";
  const uid = Number(data.uid ?? 0);
  const isRemote = data.is_remote === true;
  // Local: uid > 0 with a channel nick. Remote: explicitly flagged by server.
  const isLocal = uid > 0 && nick !== "";

  // core's get_my_address(); zidifyLinks() needs it to reach ACL-restricted
  // media on other hubs (see lib/zid.ts).
  setMyAddress(String(data.my_address ?? ""));

  // [sitename] / [baseurl] / [observer…] — see setBbcodeContext.
  setBbcodeContext({
    siteName: String(data.sitename ?? ""),
    siteRoot: String(data.baseurl ?? ""),
    observer: data.observer ?? null,
  });

  if (data.spa) {
    const validSizes   = new Set(["small", "medium", "large", "xl"]);
    const validFits    = new Set(["tile", "cover"]);
    const validFamilies = new Set(FONT_FAMILY_IDS);

    const sz  = data.spa.font_size   ?? "";
    const fam = data.spa.font_family ?? "";
    if (validSizes.has(sz) || validFamilies.has(fam)) {
      applyTypography(
        (validSizes.has(sz)    ? sz  : "medium") as FontSize,
        (validFamilies.has(fam) ? fam : "system") as FontFamily,
      );
    }

    // Only update background from server when the key is explicitly present —
    // an absent bg_url means the user has no server-side background saved yet,
    // and we should not clobber whatever is in localStorage.
    if ("bg_url" in data.spa) {
      const bgUrl = data.spa.bg_url ?? "";
      const bgFit = data.spa.bg_fit ?? "cover";
      initBackground(bgUrl, (validFits.has(bgFit) ? bgFit : "cover") as BgFit);
    }

    const validThemes = new Set(THEMES.map((t) => t.id));
    const serverTheme = data.spa.color_scheme ?? "";
    if (validThemes.has(serverTheme)) {
      initTheme(serverTheme as ThemeId, data.spa.custom_theme_colors ?? undefined);
    }

    // Sync corner radius to this identity's own saved value — without this,
    // switching channels (a full reload) leaves the previous identity's
    // radius sitting in the shared localStorage cache untouched.
    const validRadii = new Set(["none", "sm", "default", "lg", "xl"]);
    const serverRadius = data.spa.corner_radius ?? "";
    if (validRadii.has(serverRadius)) {
      applyCornerRadius(serverRadius as CornerRadius);
    }
    if (data.spa.widget_shell) applyWidgetShell(data.spa.widget_shell);
    if (data.spa.glass_ui !== undefined) applyGlass(data.spa.glass_ui);

    // Reading prefs: the user's own, else the hub default (admin → themes).
    // Absent = neither set, so keep whatever is cached locally.
    const sp = data.spa;
    if (sp.scroll_style === "endless" || sp.scroll_style === "load_more") setScrollStyle(sp.scroll_style);
    if (sp.post_height !== undefined && Number.isFinite(Number(sp.post_height))) setPostHeight(Number(sp.post_height));
    if (sp.comment_order === "oldest_first" || sp.comment_order === "newest_first") setCommentOrder(sp.comment_order);
    if (sp.thread_mode === "threaded" || sp.thread_mode === "flat") setThreadMode(sp.thread_mode === "threaded");
  }

  // For visitors data.spa holds the visited channel's display prefs, not a
  // viewer layout — sync to the server value only for local users, otherwise
  // clear any stale cache so defaults apply.
  initWidgetLayout(isLocal ? data.spa?.widget_layout : undefined);
  initWidgetTemplates(isLocal ? data.spa?.widget_templates : undefined);
  initNavOrder(isLocal ? data.spa?.nav_order : undefined);
  initKeymapPrefs(isLocal ? data.spa?.keymap : undefined);
  initDisabledFrontendModules(isLocal ? data.spa?.disabled_frontend_modules : undefined);
  initNsfwWords(isLocal ? data.nsfw?.words : undefined);
  // pconfig system/no_smilies — the server wins, or the toggle only took
  // effect in a browser that had visited Settings → Display.
  if (isLocal) setEmojiAsImages(data.system?.no_smilies !== "1");
  // pconfig spa/reply_mention — unset = on, like core.
  if (isLocal) setReplyMention(String(data.spa?.reply_mention ?? "1") !== "0");

  return {
    isLocal,
    isRemote,
    isLoggedIn: isLocal || isRemote,
    isAdmin,
    nick,
    hash: isLocal ? String(data.hash ?? "") : "",
    observerHash: isRemote ? String(data.observer_hash ?? "") : "",
    uid,
    pageSize: parseInt(data.system?.itemspage ?? "10", 10),
    updateInterval: parseInt(data.system?.update_interval ?? "60000", 10),
    notifyCountLimit: parseInt(data.system?.notifications_count_limit ?? "100", 10) || 100,
    notifyInvertOrder: !!parseInt(data.system?.invert_notifications_order ?? "0", 10),
    features: (data.features ?? {}) as Record<string, boolean>,
    localOnlyPostsEnabled: isLocal && data.spa?.local_only_posts === "1",
    postFooter: isLocal ? String(data.spa?.post_footer ?? "") : "",
    pageMimetype: String(data.system?.page_mimetype ?? ""),
    feedContacts: isLocal && data.feed_contacts === true,
    inboxRules: parseInboxRules(isLocal ? data.spa?.inbox_rules : undefined),
    // Theme-side stores (modal-host) read their prefs from here.
    composerMode: String(data.spa?.composer_mode ?? ""),
    postMode: String(data.spa?.post_mode ?? ""),
  };
}
// Singleton resource — fetched once at boot, shared across the app
const [authState, authActions] = createResource<AuthState>(fetchAuthState, {
  // initialValue: ANONYMOUS,
});

export function useAuth() {
  return authState;
}

/** Patch a single feature flag in place — call after toggling it in Settings
 *  so `isFeatureEnabled()` reflects the change immediately everywhere, without
 *  waiting for a full reload to re-fetch /spa/pconfig. */
export function setFeatureEnabled(name: string, enabled: boolean) {
  authActions.mutate((prev) =>
    prev ? { ...prev, features: { ...prev.features, [name]: enabled } } : prev,
  );
}

/** Patch the inbox rule list in place after a save, same reasoning as above. */
export function setInboxRules(rules: InboxRule[]) {
  authActions.mutate((prev) => (prev ? { ...prev, inboxRules: rules } : prev));
}

export function inboxRules(): InboxRule[] {
  return authState()?.inboxRules ?? [];
}

// Convenience derived helpers
export function isLocalUser() {
  return authState()?.isLocal ?? false;
}
export function isAdmin() {
  return authState()?.isAdmin ?? false;
}
export function isLoggedIn() {
  return authState()?.isLoggedIn ?? false;
}

/** Is this xchan the local viewer's own channel? Compare by hash: a cloned
 *  channel's address names its primary hub, so `nick@thishost` misses it on
 *  every clone. The address is only a fallback for callers without a hash. */
export function isSelf(hash?: string, address?: string): boolean {
  const a = authState();
  if (!a?.isLocal) return false;
  if (hash && a.hash) return hash === a.hash;
  return !!address && !!a.nick && address === `${a.nick}@${window.location.hostname}`;
}

export function currentHash() {
  return authState()?.hash ?? "";
}

export function currentNick() {
  return authState()?.nick ?? "";
}

/** Prefix a browser-storage key with the current channel, so one browser
 *  switching between channels doesn't show one channel's drafts in another. */
export function channelKey(key: string) {
  return `${currentNick()}:${key}`;
}
export function pageSize(): number {
  return authState()?.pageSize ?? 10;
}
export function updateInterval(): number{
	return authState()?.updateInterval ?? 60000;
}
export function notifyCountLimit(): number {
  return authState()?.notifyCountLimit ?? 100;
}
export function notifyInvertOrder(): boolean {
  return authState()?.notifyInvertOrder ?? false;
}
export function isFeatureEnabled(name: string): boolean {
  return authState()?.features[name] === true;
}
export function isFeedContactsEnabled(): boolean {
  return authState()?.feedContacts ?? false;
}
export function isLocalOnlyPostsEnabled(): boolean {
  return authState()?.localOnlyPostsEnabled ?? false;
}
export function postFooter(): string {
  return authState()?.postFooter ?? "";
}
/** Patch after saving the footer (Settings → Channel, the composer). */
export function setPostFooter(text: string) {
  authActions.mutate((prev) => (prev ? { ...prev, postFooter: text } : prev));
}
/** Channel default format for new webpages/blocks; '' means text/bbcode. */
export function pageMimetype(): string {
  return authState()?.pageMimetype ?? "";
}
/** Patch after a Privacy settings save so the composer reflects it immediately. */
export function setLocalOnlyPostsEnabled(enabled: boolean) {
  authActions.mutate((prev) =>
    prev ? { ...prev, localOnlyPostsEnabled: enabled } : prev,
  );
}
