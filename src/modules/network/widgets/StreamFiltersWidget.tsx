import { useSearchParams } from "@solidjs/router";
import {
  MdFillStar,
  MdFillNotifications,
  MdFillPerson,
  MdFillMail,
  MdFillEvent,
  MdFillClose,
  MdFillFilter_alt_off,
  MdFillFolder,
  MdFillTranslate,
  MdFillGroup,
  MdFillForum,
  MdFillKeyboard_arrow_down,
  MdFillKeyboard_arrow_right,
  MdFillTag,
  MdFillDate_range,
  MdFillPeople,
  MdFillPoll,
  MdFillSearch,
  MdFillRefresh,
  MdFillBookmark_add,
  MdFillEdit,
  MdFillPublic,
  MdFillLock,
  MdFillRss_feed,
} from "solid-icons/md";
import { createSignal, createEffect, createMemo, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useInfiniteQuery, useQuery } from "@utsukta/spa-core/lib/query";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { useI18n } from "@utsukta/spa-core/i18n";
import { applyNetwork, saveSortPref } from "../store";
import { fetchFolders, fetchStreamLangs, fetchConnectionPage, CONN_PAGE_SIZE, fetchConnections, parseNetworkParams, type AclConnection, type ForumConnection } from "../api";
import { useAuth, isFeedContactsEnabled } from "@utsukta/spa-core/store/auth-store";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { toast } from "@utsukta/spa-core/store/toast";
import { addSavedSearch } from "../saved-searches";

import { openPost, openComposer } from "@/shared/views/modal-host";

// Minimum characters before the connection typeahead searches the server.
const CONN_SEARCH_MIN_CHARS = 3;
const CONN_SEARCH_DEBOUNCE_MS = 250;

const isUrl = (val: string) => val.startsWith("https://");
import { useInstalledApps } from "@utsukta/spa-core/store/nav-store";
import { isAppInstalled } from "@utsukta/spa-core/module-registry";
import { fetchGroups, type PrivacyGroup } from "@/modules/directory/groups/api";
import { Button, IconButton } from "@ui/Button";
import PageActions, { usePageSearch } from "@/shared/views/layout/PageActions";
import { Input } from "@ui/Field";
import { WidgetShell } from "@ui/WidgetShell";
import { Badge, CountBadge } from "@ui/Badge";
import { Avatar } from "@ui/Avatar";
import { Menu, MenuItem } from "@ui/Menu";
import { Chip } from "@ui/Chip";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";

// The widget is laid out by how filters combine (see the backend's
// Concerns/StreamFilters.php): "Show" flags each narrow the stream (AND),
// post types are alternatives (OR — one comma-separated verb list), a stream
// comes from one source at a time, and refinements narrow it further.
type FilterChip = { key: string; labelKey: string; Icon: typeof MdFillStar; /** URL value when on; "1" by default. */ value?: string };
const SHOW_CHIPS: readonly FilterChip[] = [
  { key: "star",  labelKey: "network.starred",         Icon: MdFillStar          },
  { key: "pf",    labelKey: "network.following",       Icon: MdFillNotifications },
  { key: "conv",  labelKey: "network.conversations",   Icon: MdFillPerson        },
  { key: "dm",    labelKey: "network.direct_messages", Icon: MdFillMail          },
];
const TYPE_CHIPS: readonly FilterChip[] = [
  { key: "event", labelKey: "network.events",          Icon: MdFillEvent         },
  { key: "poll",  labelKey: "network.polls",           Icon: MdFillPoll          },
];

/**
 * What differs between the pages this panel filters. Everything else — the
 * groups, sources, refinements — is shared: both /spa/network and
 * /spa/hq-messages read the same params through Concerns/StreamFilters.
 */
export interface FilterHost {
  /** Re-fetch after a URL change; a host whose list reads the URL itself passes a no-op. */
  apply: (params: Record<string, string | string[] | undefined>) => void;
  /** The "Show" group's flags. */
  show: readonly FilterChip[];
  /** Extra URL keys the host filters by, so Clear and the dot know them. */
  extraKeys?: readonly string[];
  /** Folder filter (the inbox has folders as sections instead). */
  folders?: boolean;
  /** RSS as a source (the inbox has it as a section instead). */
  rss?: boolean;
  /** Network-only: paste a post URL to import it, save a search. */
  importAndSave?: boolean;
  searchPlaceholderKey?: string;
}

export const NETWORK_HOST: FilterHost = {
  apply: (params) => applyNetwork(parseNetworkParams(params)),
  show: SHOW_CHIPS,
  folders: true,
  rss: true,
  importAndSave: true,
};

// Every key the panel can set — Clear empties them, the header dot reads them.
const FILTER_KEYS = [
  "order", "range", "search", "tag", "lang", "file", "event", "poll", "rss",
  "dbegin", "dend", "cmin", "cmax", "cid", "gid", "forums", "xchan_label",
];

/** One labelled filter group; the hint says how its filters combine. */
function FilterGroup(props: { label: string; hint: string; children: JSX.Element }) {
  return (
    <section role="group" aria-label={props.label} class="py-2">
      <div class="flex items-baseline justify-between gap-2 px-2.5 pb-1.5">
        <h3 class="hz-filters-head text-xs font-semibold text-txt">{props.label}</h3>
        <span class="text-[0.6875rem] text-muted">{props.hint}</span>
      </div>
      {props.children}
    </section>
  );
}

const str = (v: string | string[] | undefined): string =>
  Array.isArray(v) ? (v[0] ?? "") : (v ?? "");

const INPUT_CLS =
  "h-8 w-full text-sm border border-rim rounded-lg bg-surface text-txt " +
  "placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent " +
  "py-1.5 px-2.5";

// ── Forum / connection list with unread badges ───────────────────────────────
// People: unread-first pages of CONN_PAGE_SIZE, "Load more" fetches the next.
// Fetched only once the section is opened.
function usePeoplePages(enabled: () => boolean) {
  return useInfiniteQuery(() => ({
    queryKey: ["network-conns", "person"],
    queryFn: ({ pageParam }) => fetchConnectionPage("person", pageParam),
    enabled: enabled(),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return last.items.length && loaded < last.total ? loaded : undefined;
    },
  }));
}

// ponytail: one request of up to 200 (the API's cap) — a user's forum list is
// small. Sorted unread-first here: unread counts change between requests, so
// paging the server over that order repeated and skipped forums.
const FORUM_LIMIT = 200;
const byUnseen = (a: ForumConnection, b: ForumConnection) =>
  b.unseen - a.unseen || a.name.localeCompare(b.name);

// Unread counts can shift between page fetches, so a row may come back twice.
const uniqueById = (items: ForumConnection[]) => [...new Map(items.map((c) => [c.id, c])).values()];

function ConnFilterList(props: {
  items: ForumConnection[];
  more?: ReturnType<typeof usePeoplePages>;
  cid: string;
  Icon: typeof MdFillForum;
  onSelect: (c: ForumConnection) => void;
  extra?: (c: ForumConnection) => JSX.Element;
}) {
  const { t } = useI18n();
  return (
    <>
      <For each={props.items}>
        {(c) => {
          const active = () => props.cid === String(c.id);
          return (
            <div class="flex items-center gap-0.5">
              <button
                onClick={() => props.onSelect(c)}
                title={c.address}
                class={["flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-left", {
                  "bg-accent-muted text-accent font-medium": active(),
                  "text-muted hover:bg-elevated hover:text-txt": !active(),
                }]}
              >
                <props.Icon size={13} class="shrink-0" />
                <span class="flex-1 truncate">{c.name}</span>
                <CountBadge n={c.unseen} />
              </button>
              {props.extra?.(c)}
            </div>
          );
        }}
      </For>
      <Show when={props.more?.hasNextPage}>
        <button
          onClick={() => props.more!.fetchNextPage()}
          disabled={props.more!.isFetchingNextPage}
          class="w-full px-2.5 py-1.5 rounded-lg text-xs text-left text-accent hover:bg-elevated transition-colors disabled:opacity-50"
        >
          {t("network.load_more")}
        </button>
      </Show>
    </>
  );
}

// ── Post to forum ─────────────────────────────────────────────────────────────

// Core can't tell a public forum from a private one (xchan_pubforum just means
// "is a group"), so the user picks. Public = a plain mention, which the forum
// redelivers via tag_deliver. Members only = ACL restricted to the forum
// itself, which is what classic core presets when a forum is selected
// (Module/Network.php def_acl); the mention stays so the body still links it.
function ForumPostMenu(props: { forum: ForumConnection }) {
  const { t } = useI18n();
  const auth = useAuth();
  const compose = (membersOnly: boolean) => {
    const f = props.forum;
    // One scope per audience: openComposer focuses an open composer with the
    // same scope, so a shared one made "Public" resurface a members-only draft.
    const scope = `post:forum:${f.id}:${membersOnly ? "members" : "public"}`;
    openComposer({
      kind: "post",
      scope,
      title: t("network.post_to_forum", { name: f.name }),
      props: {
        profileUid: auth()?.uid ?? 0,
        scopeKey: scope,
        initialBody: `@{${f.address}} `,
        // Explicit, or PostComposer falls back to its "connections" default.
        initialAclMode: "public",
        ...(membersOnly && {
          initialAclMode: "custom",
          initialAllowEntries: new Set([`c:${f.xid}`]),
          initialResolvedEntries: [{
            type: "c", xid: f.xid, id: f.xid, name: f.name,
            nick: f.address, link: f.address, photo: f.photo,
          }],
        }),
      },
    });
  };

  return (
    <Menu
      label={t("network.post_to_forum", { name: props.forum.name })}
      class="w-48"
      trigger={(p) => (
        <IconButton label={t("network.post_to_forum", { name: props.forum.name })} size="sm" {...p}>
          <MdFillEdit size={13} />
        </IconButton>
      )}
    >
      <MenuItem icon={<MdFillPublic size={14} />} onClick={() => compose(false)}>{t("network.forum_post_public")}</MenuItem>
      <MenuItem icon={<MdFillLock size={14} />} onClick={() => compose(true)}>{t("network.forum_post_members")}</MenuItem>
    </Menu>
  );
}

// ── Affinity slider ───────────────────────────────────────────────────────────

const AFFINITY_MAX = 99;

const THUMB_CLS = [
  // Fill the full track area but only capture events on the thumb itself
  "absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none",
  "[&::-webkit-slider-runnable-track]:bg-transparent",
  "[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5",
  "[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white",
  "[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-accent [&::-webkit-slider-thumb]:shadow-sm",
  "[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:cursor-grab",
  "[&::-moz-range-track]:bg-transparent [&::-moz-range-progress]:bg-transparent",
  "[&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full",
  "[&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:[border:2px_solid_var(--color-accent)] [&::-moz-range-thumb]:shadow-sm",
  "[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:cursor-grab",
].join(" ");

function AffinitySlider(props: { min: number; max: number; onChange: (min: number, max: number) => void }) {
  const { t } = useI18n();
  // Follow the applied range; dragging writes locally until it's applied.
  const [lo, setLo] = createSignal(() => props.min);
  const [hi, setHi] = createSignal(() => props.max);

  const commit = () => props.onChange(lo(), hi());
  const lPct = () => `${(lo() / AFFINITY_MAX) * 100}%`;
  const rPct = () => `${100 - (hi() / AFFINITY_MAX) * 100}%`;
  // Raise min above max when they're close so the user can always grab min and drag left
  const minOnTop = () => lo() >= hi() - 5;

  return (
    <div>
      <span class="text-xs text-muted font-medium">{t("connection.closeness")}</span>
      <div class="mt-3">
        <div class="relative h-5 mx-[7px]">
          <div class="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-[3px] rounded-full bg-elevated pointer-events-none" />
          <div
            class="absolute top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-accent pointer-events-none"
            style={{ left: lPct(), right: rPct() }}
          />
          <input
            type="range" min={0} max={AFFINITY_MAX} step={1} value={lo()}
            onInput={(e) => {
              const clamped = Math.min(Number(e.currentTarget.value), hi());
              e.currentTarget.value = String(clamped);
              setLo(clamped);
            }}
            onPointerUp={commit}
            class={THUMB_CLS}
            style={{ "z-index": minOnTop() ? 20 : 10 }}
          />
          <input
            type="range" min={0} max={AFFINITY_MAX} step={1} value={hi()}
            onInput={(e) => {
              const clamped = Math.max(Number(e.currentTarget.value), lo());
              e.currentTarget.value = String(clamped);
              setHi(clamped);
            }}
            onPointerUp={commit}
            class={THUMB_CLS}
            style={{ "z-index": minOnTop() ? 10 : 20 }}
          />
        </div>
        <div class="relative h-4 mt-1 mx-[7px]">
          <span class="absolute left-0 text-[0.625rem] text-muted">{t("connection.aff_me")}</span>
          <span class="absolute left-[25%] -translate-x-1/2 text-[0.625rem] text-muted">{t("connection.aff_family")}</span>
          <span class="absolute left-1/2 -translate-x-1/2 text-[0.625rem] text-muted">{t("connection.aff_friends")}</span>
          <span class="absolute left-[75%] -translate-x-1/2 text-[0.625rem] text-muted">{t("connection.aff_acquaintances")}</span>
          <span class="absolute right-0 text-[0.625rem] text-muted">{t("connection.aff_all")}</span>
        </div>
      </div>
    </div>
  );
}

export default function StreamFiltersWidget(props: WidgetProps & { host?: FilterHost }) {
  const { t, locale } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  // A widget's host is fixed for its lifetime — read once.
  const host = untrack(() => props.host) ?? NETWORK_HOST;
  const allKeys = [...FILTER_KEYS, ...host.show.map((c) => c.key), ...(host.extraKeys ?? [])];
  const [folders] = createQueryResource("network-folders", fetchFolders);
  const [langs] = createQueryResource("network-langs", fetchStreamLangs);
  // "de" → "German" in the UI language; a code Intl doesn't know stays a code.
  const langName = (code: string) => {
    try { return new Intl.DisplayNames([locale()], { type: "language" }).of(code) ?? code; }
    catch { return code; }
  };

  const installedApps = useInstalledApps();
  const privacyGroupsInstalled = () => isAppInstalled(installedApps(), "/group");
  const affinityInstalled = () => isAppInstalled(installedApps(), "/affinity");
  const [privacyGroups] = createQueryResource(
    "privacy-groups",
    () => privacyGroupsInstalled() || null,
    (): Promise<PrivacyGroup[]> => fetchGroups(),
  );
  const [forumInput, setForumInput] = createSignal("");
  const forums = useQuery(() => ({
    queryKey: ["network-conns", "forum"],
    queryFn: () => fetchConnectionPage("forum", 0, FORUM_LIMIT),
  }));
  const forumTotal = () => forums.data?.items.length ?? 0;
  const forumList = createMemo(() => {
    const q = forumInput().trim().toLowerCase();
    const all = forums.data?.items ?? [];
    return (q ? all.filter((f) => f.name.toLowerCase().includes(q) || f.address?.toLowerCase().includes(q)) : [...all]).sort(byUnseen);
  });
  // A stream comes from one source at a time: picking one clears the rest.
  const pickSource = (patch: Record<string, string | undefined>) => {
    sp({ cid: undefined, gid: undefined, forums: undefined, rss: undefined, xchan_label: undefined, ...patch });
    setTimeout(applyNow, 0);
  };
  // Clicking the active forum/connection again clears the filter.
  const selectListed = (c: ForumConnection) => {
    const off = str(searchParams.cid) === String(c.id);
    pickSource(off ? {} : { cid: String(c.id), xchan_label: c.name });
  };
  const allForums = () => searchParams.forums === "1";

  const tag    = () => str(searchParams.tag);
  const lang   = () => str(searchParams.lang);
  const file   = () => str(searchParams.file);
  const dbegin = () => str(searchParams.dbegin);
  const dend   = () => str(searchParams.dend);
  const cmin   = () => str(searchParams.cmin);
  const cmax   = () => str(searchParams.cmax);

  const [folderOpen,    setFolderOpen]    = createSignal(untrack(() => !!str(searchParams.file)));
  const [groupsOpen,    setGroupsOpen]    = createSignal(untrack(() => !!str(searchParams.gid)));
  const [forumsOpen,    setForumsOpen]    = createSignal(untrack(() => !!str(searchParams.cid) || allForums()));
  const [tagOpen,       setTagOpen]       = createSignal(untrack(() => !!str(searchParams.tag)));
  const [langOpen,      setLangOpen]      = createSignal(untrack(() => !!str(searchParams.lang)));
  const [dateOpen,      setDateOpen]      = createSignal(untrack(() => !!(str(searchParams.dbegin) || str(searchParams.dend))));
  const [affinityOpen,  setAffinityOpen]  = createSignal(untrack(() => !!(str(searchParams.cmin) || str(searchParams.cmax))));

  createEffect(() => !!(file()), (on) => { if (on) setFolderOpen(true); });
  createEffect(() => !!(str(searchParams.gid)), (on) => { if (on) setGroupsOpen(true); });
  createEffect(() => !!(str(searchParams.cid) || allForums()), (on) => { if (on) setForumsOpen(true); });
  createEffect(() => !!(tag()), (on) => { if (on) setTagOpen(true); });
  createEffect(() => !!(lang()), (on) => { if (on) setLangOpen(true); });
  createEffect(() => !!(dbegin() || dend()), (on) => { if (on) setDateOpen(true); });
  createEffect(() => !!(cmin() || cmax()), (on) => { if (on) setAffinityOpen(true); });

  const search     = () => str(searchParams.search);
  const cid        = () => str(searchParams.cid);
  const gid        = () => str(searchParams.gid);
  const xchanLabel = () => str(searchParams.xchan_label);

  const [connOpen, setConnOpen] = createSignal(untrack(() => !!(str(searchParams.cid) || str(searchParams.gid))));
  const people = usePeoplePages(connOpen);
  const [connInput, setConnInput] = createSignal("");
  const [debouncedConnQuery, setDebouncedConnQuery] = createSignal("");
  let connDebounceTimer: number | undefined;
  createEffect(connInput, (q) => {
    window.clearTimeout(connDebounceTimer);
    const trimmed = q.trim();
    if (trimmed.length < CONN_SEARCH_MIN_CHARS) { setDebouncedConnQuery(""); return; }
    connDebounceTimer = window.setTimeout(() => setDebouncedConnQuery(trimmed), CONN_SEARCH_DEBOUNCE_MS);
  });
  const [connResults] = createQueryResource(
    "acl-stream-search",
    () => debouncedConnQuery() || false,
    (q) => fetchConnections({ search: q, count: 8 }),
  );
  const suggestions = () => {
    if (connInput().trim().length < CONN_SEARCH_MIN_CHARS || connResults.loading) return [];
    return connResults() ?? [];
  };

  const [importing, setImporting] = createSignal(false);

  function sp(overrides: Record<string, string | undefined>) {
    setSearchParams({ ...overrides }, { replace: true });
  }

  const hasAnyFilter = () => allKeys.some((k) => !!str(searchParams[k]));
  const applyNow = () => host.apply(searchParams);

  let searchTimer: ReturnType<typeof setTimeout>;
  function onSearchInput(val: string) {
    sp({ search: val || undefined });
    clearTimeout(searchTimer);
    // Don't trigger stream search for URLs — wait for Enter
    if (!(host.importAndSave && isUrl(val))) searchTimer = setTimeout(applyNow, 400);
  }

  async function handleUrlImport(url: string) {
    setImporting(true);
    try {
      const res = await apiFetch(`/spa/search?url=${encodeURIComponent(url)}`);
      const body = await res.json();
      if (!res.ok) {
        toast.error(body?.error?.message ?? "Could not fetch post");
        return;
      }
      openPost(body.data.uuid, { onClose: () => sp({ search: undefined }) });
    } catch {
      toast.error("Network error — could not fetch post");
    } finally {
      setImporting(false);
    }
  }

  // The panel is a drawer on mobile, so its search is offered as the
  // floating search button too (pasting a post URL imports it, as here).
  usePageSearch(() => ({
    value: search(),
    placeholder: t((host.searchPlaceholderKey ?? "network.search_placeholder") as any),
    onSearch: (q) => {
      sp({ search: q || undefined });
      if (host.importAndSave && isUrl(q)) void handleUrlImport(q);
      else setTimeout(applyNow, 0);
    },
    onClear: () => { sp({ search: undefined }); setTimeout(applyNow, 0); },
  }));

  function selectConnection(c: AclConnection) {
    pickSource({
      cid:         c.type === "c" ? String(c.id) : undefined,
      gid:         c.type === "g" ? String(c.id) : undefined,
      xchan_label: c.name,
    });
    setConnInput("");
  }

  function clearConnection() {
    pickSource({});
    setConnInput("");
  }

  const hasSaveableSearch = () => !!(search() || tag() || xchanLabel());

  function captureParams(): Record<string, string> {
    const keys = ["order","range","search","tag","lang","file","star","pf","conv","dm","event","poll","rss","dbegin","dend","cmin","cmax","cid","gid","forums","xchan_label"];
    const p: Record<string, string> = {};
    for (const k of keys) {
      const v = str(searchParams[k]);
      if (v) p[k] = v;
    }
    return p;
  }

  function autoLabel(): string {
    if (search())     return search();
    if (tag())        return `#${tag()}`;
    if (xchanLabel()) return xchanLabel();
    const parts: string[] = [];
    for (const chip of [...host.show, ...TYPE_CHIPS]) if (searchParams[chip.key] === (chip.value ?? "1")) parts.push(t(chip.labelKey as any));
    return parts.join(", ") || t("network.save_search");
  }

  async function saveSearch() {
    await addSavedSearch(autoLabel(), captureParams());
    toast.success(t("network.search_saved"));
  }

  function clearAll() {
    if (host === NETWORK_HOST) saveSortPref();
    setSearchParams(Object.fromEntries(allKeys.map((k) => [k, undefined])), { replace: true });
    setConnInput("");
    setTimeout(applyNow, 0);
  }

  const isOn = (c: FilterChip) => searchParams[c.key] === (c.value ?? "1");
  function toggle(c: FilterChip) {
    setSearchParams({ [c.key]: isOn(c) ? undefined : (c.value ?? "1") }, { replace: true });
    setTimeout(applyNow, 0);
  }

  return (
    <WidgetShell
      title={t("network.filters")}
      actions={
        hasAnyFilter() ? (
          <IconButton label={t("network.clear_filters")} size="sm" onClick={clearAll}>
            <MdFillFilter_alt_off size={12} />
          </IconButton>
        ) : undefined
      }
    >
      {/* The panel is a drawer on mobile — clearing from the page's sheet
          saves opening it just to undo a filter. */}
      <PageActions mobileOnly actions={[
        { label: t("network.clear_filters"), icon: MdFillFilter_alt_off, onClick: clearAll, show: hasAnyFilter() },
      ]} />
      <div class="hz-filters px-3 py-1 divide-y divide-rim">
        {/* Search — plain text, or paste a post URL and press Enter to import */}
        <div class="px-0.5 pt-1 pb-2">
          <Show
            when={!importing()}
            fallback={
              <Badge tone="accent">
                <MdFillRefresh size={13} class="animate-spin shrink-0" />
                {t("network.fetching_post")}
              </Badge>
            }
          >
            <div class="relative">
              <span class={["absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none", { "text-success-txt": !!host.importAndSave && isUrl(search()), "text-muted": !(host.importAndSave && isUrl(search())) }]}>
                <MdFillSearch size={13} />
              </span>
              <input
                type="search"
                placeholder={t((host.searchPlaceholderKey ?? "network.search_placeholder") as any)}
                data-stream-filter-search
                value={search()}
                onInput={(e) => onSearchInput(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && host.importAndSave && isUrl(search())) {
                    e.preventDefault();
                    handleUrlImport(search());
                  }
                }}
                class={[`${INPUT_CLS} pl-6`, {
                  "border-success focus:ring-success": !!host.importAndSave && isUrl(search()),
                  "pr-7": hasSaveableSearch(),
                }]}
              />
              <Show when={host.importAndSave && hasSaveableSearch()}>
                <button onClick={() => void saveSearch()} title={t("network.save_search")}
                  class="absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded-md
                         text-muted hover:text-accent hover:bg-elevated transition-colors">
                  <MdFillBookmark_add size={14} />
                </button>
              </Show>
            </div>
          </Show>
        </div>

        <FilterGroup label={t("network.filters_show")} hint={t("network.filters_match_all")}>
          <div class="flex flex-wrap gap-1.5 px-2.5">
            <For each={host.show}>
              {(chip) => (
                <Chip size="md" selected={isOn(chip)} onClick={() => toggle(chip)}
                  icon={<chip.Icon size={13} />}>
                  {t(chip.labelKey as any)}
                </Chip>
              )}
            </For>
          </div>
        </FilterGroup>

        <FilterGroup label={t("network.filters_type")} hint={t("network.filters_match_any")}>
          <div class="flex flex-wrap gap-1.5 px-2.5">
            <For each={TYPE_CHIPS}>
              {(chip) => (
                <Chip size="md" selected={isOn(chip)} onClick={() => toggle(chip)}
                  icon={<chip.Icon size={13} />}>
                  {t(chip.labelKey as any)}
                </Chip>
              )}
            </For>
          </div>
        </FilterGroup>

        <FilterGroup label={t("network.filters_from")} hint={t("network.filters_one_source")}>
        {/* Connection */}
        <div>
          <button
            onClick={() => setConnOpen((o) => !o)}
            class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                   transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
          >
            <MdFillPerson size={15} class="shrink-0" />
            <span class="flex-1">{t("network.filter_by_connection")}</span>
            <Show when={!!(cid() || gid())}>
              <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
            </Show>
            <Show when={connOpen()} fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}>
              <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
            </Show>
          </button>
          <Show when={connOpen()}>
            <div class="pl-6 pr-2 pt-1 pb-1">
              <Show
                when={!(cid() || gid())}
                fallback={
                  <Badge tone="accent">
                    <MdFillPerson size={13} class="shrink-0" />
                    <span class="truncate">{xchanLabel() || cid() || gid()}</span>
                    <IconButton label={t("network.remove")} class="shrink-0" onClick={clearConnection}>
                      <MdFillClose size={12} />
                    </IconButton>
                  </Badge>
                }
              >
                <Input
                  class="w-full"
                  type="text"
                  placeholder={t("network.connection_placeholder")}
                  value={connInput()}
                  onInput={(e) => setConnInput(e.currentTarget.value)}
                />
                <Show when={suggestions().length > 0}>
                  <ul class="mt-1 max-h-56 overflow-y-auto rounded-lg border border-rim bg-surface py-1">
                    <For each={suggestions()}>
                      {(c) => (
                        <li>
                          <button
                            onClick={() => selectConnection(c)}
                            class="w-full flex items-center gap-2 px-2.5 py-1.5
                                   text-sm text-left hover:bg-elevated transition-colors text-txt"
                          >
                            <Show when={c.photo}>
                              <Avatar src={c.photo} size={6} />
                            </Show>
                            <span class="flex flex-col min-w-0">
                              <span class="truncate font-medium text-txt">{c.name}</span>
                              <span class="truncate text-xs text-muted">{c.link || c.nick}</span>
                            </span>
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </Show>
              <Show when={!connInput().trim()}>
                <div class="mt-1 space-y-0.5">
                  <ConnFilterList items={uniqueById(people.data?.pages.flatMap((p) => p.items) ?? [])} more={people} cid={cid()} Icon={MdFillPerson} onSelect={selectListed} />
                </div>
              </Show>
            </div>
          </Show>
        </div>

        <Show when={privacyGroupsInstalled() && !privacyGroups.loading && (privacyGroups() ?? []).length > 0}>
          <div>
            <button
              onClick={() => setGroupsOpen((o) => !o)}
              class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                     transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
            >
              <MdFillGroup size={15} class="shrink-0" />
              <span class="flex-1">{t("network.privacy_groups")}</span>
              <Show when={!!str(searchParams.gid)}>
                <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
              </Show>
              <Show
                when={groupsOpen()}
                fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}
              >
                <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
              </Show>
            </button>
            <Show when={groupsOpen()}>
              <div class="pl-6 pt-1 pb-0.5 space-y-0.5">
                <button
                  onClick={() => pickSource({})}
                  class={["w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-left", {
                    "bg-accent text-accent-fg font-medium": !str(searchParams.gid),
                    "text-muted hover:bg-elevated hover:text-txt": !!str(searchParams.gid),
                  }]}
                >
                  {t("network.folder_all")}
                </button>
                <For each={privacyGroups() ?? []}>
                  {(group) => {
                    const active = () => str(searchParams.gid) === String(group.id);
                    return (
                      <button
                        onClick={() => pickSource({ gid: String(group.id), xchan_label: group.name })}
                        class={["w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-left", {
                          "bg-accent-muted text-accent font-medium": active(),
                          "text-muted hover:bg-elevated hover:text-txt": !active(),
                        }]}
                      >
                        <MdFillGroup size={13} class="shrink-0" />
                        <span class="truncate">{group.name}</span>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>
          </div>
        </Show>

        <Show when={forumTotal() > 0}>
          <div>
            <button
              onClick={() => setForumsOpen((o) => !o)}
              class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                     transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
            >
              <MdFillForum size={15} class="shrink-0" />
              <span class="flex-1">{t("network.forums")}</span>
              <Show when={!!str(searchParams.cid) || allForums()}>
                <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
              </Show>
              <Show
                when={forumsOpen()}
                fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}
              >
                <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
              </Show>
            </button>
            <Show when={forumsOpen()}>
              <div class="pl-6 pt-1 pb-0.5 space-y-0.5">
                <Show when={forumTotal() > CONN_PAGE_SIZE}>
                  <div class="pr-2 pb-1">
                    <Input
                      class="w-full"
                      type="text"
                      placeholder={t("network.forum_placeholder")}
                      value={forumInput()}
                      onInput={(e) => setForumInput(e.currentTarget.value)}
                    />
                  </div>
                </Show>
                {/* Posts from every forum (forums=1); toggles off when active. Also
                    clears a single-forum filter whose entry isn't listed. */}
                <button
                  onClick={() => pickSource({ forums: allForums() ? undefined : "1" })}
                  aria-pressed={(allForums()) ? "true" : "false"}
                  class={["w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-left", {
                    "bg-accent-muted text-accent font-medium": allForums(),
                    "text-muted hover:bg-elevated hover:text-txt": !allForums(),
                  }]}
                >
                  <MdFillForum size={13} class="shrink-0" />
                  {t("network.folder_all")}
                </button>
                <ConnFilterList
                  items={forumList()}
                  cid={cid()}
                  Icon={MdFillForum}
                  onSelect={selectListed}
                  extra={(f) => <ForumPostMenu forum={f} />}
                />
              </div>
            </Show>
          </div>
        </Show>

        <Show when={host.rss && isFeedContactsEnabled()}>
          <button
            onClick={() => pickSource({ rss: searchParams.rss === "1" ? undefined : "1" })}
            aria-pressed={searchParams.rss === "1" ? "true" : "false"}
            class={["w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors text-left", {
              "bg-accent-muted text-accent font-medium": searchParams.rss === "1",
              "text-muted hover:bg-elevated hover:text-txt": searchParams.rss !== "1",
            }]}
          >
            <MdFillRss_feed size={15} class="shrink-0" />
            <span>{t("network.rss_feeds")}</span>
          </button>
        </Show>
        </FilterGroup>

        <FilterGroup label={t("network.filters_refine")} hint={t("network.filters_match_all")}>
        <Show when={host.folders && !folders.loading && (folders() ?? []).length > 0}>
          <div>
            <button
              onClick={() => setFolderOpen((o) => !o)}
              class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                     transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
            >
              <MdFillFolder size={15} class="shrink-0" />
              <span class="flex-1">{t("network.folder")}</span>
              <Show when={!!file()}>
                <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
              </Show>
              <Show
                when={folderOpen()}
                fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}
              >
                <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
              </Show>
            </button>
            <Show when={folderOpen()}>
              <div class="pl-6 pt-1 pb-0.5 flex flex-wrap gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  pressed={!file()}
                  onClick={() => { sp({ file: undefined }); setTimeout(applyNow, 0); }}
                >
                  {t("network.folder_all")}
                </Button>
                <For each={folders() ?? []}>
                  {(folder) => (
                    <Button
                      variant="ghost"
                      size="sm"
                      pressed={file() === folder}
                      onClick={() => { sp({ file: folder }); setTimeout(applyNow, 0); }}
                    >
                      <MdFillFolder size={11} class="shrink-0" />
                      <span class="truncate max-w-[120px]">{folder}</span>
                    </Button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Show>

        {/* Tag */}
        <div>
          <button
            onClick={() => setTagOpen((o) => !o)}
            class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                   transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
          >
            <MdFillTag size={15} class="shrink-0" />
            <span class="flex-1">{t("network.tag")}</span>
            <Show when={!!tag()}>
              <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
            </Show>
            <Show when={tagOpen()} fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}>
              <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
            </Show>
          </button>
          <Show when={tagOpen()}>
            <div class="pl-6 pr-2 pt-1 pb-1">
              <Input
                class="w-full"
                type="text"
                placeholder={t("network.tag_placeholder")}
                value={tag()}
                onInput={(e) => sp({ tag: e.currentTarget.value || undefined })}
                onBlur={applyNow}
                onKeyDown={(e) => e.key === "Enter" && applyNow()}
              />
            </div>
          </Show>
        </div>

        {/* Language — item.lang, core's per-post language guess */}
        <Show when={(langs() ?? []).length > 1 || !!lang()}>
          <div>
            <button
              onClick={() => setLangOpen((o) => !o)}
              class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                     transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
            >
              <MdFillTranslate size={15} class="shrink-0" />
              <span class="flex-1">{t("network.language")}</span>
              <Show when={!!lang()}>
                <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
              </Show>
              <Show when={langOpen()} fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}>
                <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
              </Show>
            </button>
            <Show when={langOpen()}>
              <div class="pl-6 pt-1 pb-0.5 flex flex-wrap gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  pressed={!lang()}
                  onClick={() => { sp({ lang: undefined }); setTimeout(applyNow, 0); }}
                >
                  {t("network.folder_all")}
                </Button>
                <For each={langs() ?? []}>
                  {(l) => (
                    <Button
                      variant="ghost"
                      size="sm"
                      pressed={lang() === l.lang}
                      onClick={() => { sp({ lang: l.lang }); setTimeout(applyNow, 0); }}
                    >
                      {langName(l.lang)}
                    </Button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Show>

        {/* Date range */}
        <div>
          <button
            onClick={() => setDateOpen((o) => !o)}
            class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                   transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
          >
            <MdFillDate_range size={15} class="shrink-0" />
            <span class="flex-1">{t("network.date_range")}</span>
            <Show when={!!(dbegin() || dend())}>
              <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
            </Show>
            <Show when={dateOpen()} fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}>
              <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
            </Show>
          </button>
          <Show when={dateOpen()}>
            <div class="pl-6 pr-2 pt-1 pb-1 space-y-2">
              <label class="flex flex-col gap-1">
                <span class="text-xs text-muted">{t("network.date_from")}</span>
                <Input
                  class="w-full"
                  type="date"
                  value={dbegin()}
                  onChange={(e) => { sp({ dbegin: e.currentTarget.value || undefined }); setTimeout(applyNow, 0); }}
                />
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-xs text-muted">{t("network.date_to")}</span>
                <Input
                  class="w-full"
                  type="date"
                  value={dend()}
                  onChange={(e) => { sp({ dend: e.currentTarget.value || undefined }); setTimeout(applyNow, 0); }}
                />
              </label>
            </div>
          </Show>
        </div>

        {/* Closeness / Affinity — only when the Affinity Tool app is installed */}
        <Show when={affinityInstalled()}>
          <div>
            <button
              onClick={() => setAffinityOpen((o) => !o)}
              class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                     transition-colors text-left text-muted hover:bg-elevated hover:text-txt"
            >
              <MdFillPeople size={15} class="shrink-0" />
              <span class="flex-1">{t("connection.closeness")}</span>
              <Show when={!!(cmin() || cmax())}>
                <span class="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
              </Show>
              <Show when={affinityOpen()} fallback={<MdFillKeyboard_arrow_right size={15} class="shrink-0" />}>
                <MdFillKeyboard_arrow_down size={15} class="shrink-0" />
              </Show>
            </button>
            <Show when={affinityOpen()}>
              <div class="pl-(--ws-px) pr-2 pt-2 pb-2">
                <AffinitySlider
                  min={cmin() ? Number(cmin()) : 0}
                  max={cmax() ? Number(cmax()) : AFFINITY_MAX}
                  onChange={(min, max) => {
                    const isDefault = min === 0 && max === AFFINITY_MAX;
                    sp({
                      cmin: isDefault ? undefined : String(min),
                      cmax: isDefault ? undefined : String(max),
                    });
                    setTimeout(applyNow, 0);
                  }}
                />
              </div>
            </Show>
          </div>
        </Show>
        </FilterGroup>
      </div>
    </WidgetShell>
  );
}
