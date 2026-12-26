// Mailbox over the local message store: a settings-style section nav (see
// SubPageLayout / SettingsView) listing the feeds and the user's file folders,
// with HQ's message list as the detail pane. The list reads through
// message-store.ts, so it renders from IndexedDB when there's no network.
//
// The list does the mail behaviour itself (star/trash/file, selection, keys,
// drag, and the full-width reader) - see MessageList's `actions`/`selectable`/
// `reader` props. This view owns the chrome around it: the feed + folder
// sidebar (which doubles as the drag-and-drop target list), the toolbar and
// Empty Trash. Filtering is the right-sidebar filter panel (InboxFiltersWidget),
// which writes the URL this view reads.
import { createSignal, createMemo, onSettled, onCleanup, For, Show, type Component } from "solid-js";
import { Portal } from "@solidjs/web";
import { topLayer } from "@utsukta/spa-core/lib/top-layer";
import { useLocation, useSearchParams } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useOnlineStatus } from "@utsukta/spa-core/lib/useOnlineStatus";
import { keyLabel, liveHints } from "@utsukta/spa-core/lib/shortcuts";
import { syncInbox, setInboxActive, syncProgress } from "@utsukta/spa-core/lib/message-store";
import { liveSubscribeUser } from "@utsukta/spa-core/lib/live";
import { toast } from "@utsukta/spa-core/store/toast";
import { useAuth, isFeedContactsEnabled } from "@utsukta/spa-core/store/auth-store";
import { useInstalledApps } from "@utsukta/spa-core/store/nav-store";
import { isAppInstalled } from "@utsukta/spa-core/module-registry";
import { MdOutlineDelete, MdOutlineEdit, MdOutlineMail, MdOutlineFilter_alt, MdOutlineRss_feed } from "solid-icons/md";
import PageActions, { useMobileActions } from "@/shared/views/layout/PageActions";
import { openComposer } from "@/shared/views/modal-host";
import SubPageLayout, { type SubPageItem } from "@/shared/views/SubPageLayout";
import { TRASH, emptyFolder } from "../actions";
import { parseQuery } from "../query";
import { postTypeVerb } from "@/modules/network/api";
import { createFolderCounts } from "../folders";
import RulesPane from "../RulesPane";
import { dragPreview, hoverFolder, registerDropTarget } from "../useDragToFolder";
import {
  MessageList,
  TYPE_ICON_PATH,
  FOLDER_ICON_PATH,
  FEED_META,
  type FeedType,
  type MessageType,
} from "@/modules/hq/widgets/MessageList";
import { Badge, CountBadge } from "@ui/Badge";
import { buttonClass } from "@ui/Button";
import { ProgressBar } from "@ui/ProgressBar";

import { cardClass } from "@ui/Card";
const FOLDER_PREFIX = "folder/";

const COMPOSE_BTN = `hz-inbox-compose ${buttonClass("primary")} flex-1`;

const TRASH_ICON =
  "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16";

// Section key → the feed the message list should show. Keys are URL segments
// under /inbox; folders get their own "folder/<name>" keys built at runtime.
const FEED_SECTIONS: { key: string; type: MessageType }[] = [
  { key: "all", type: "" },
  { key: "direct", type: "direct" },
  { key: "starred", type: "starred" },
  { key: "notices", type: "notification" },
];

// The full inbox narrowed to posts from RSS connections (net=rss, see
// Concerns/StreamFilters). Listed under Inbox only when the hub allows feeds.
const RSS_KEY = "rss";
const feedSections = () =>
  isFeedContactsEnabled()
    ? [FEED_SECTIONS[0], { key: RSS_KEY, type: "" as MessageType }, ...FEED_SECTIONS.slice(1)]
    : FEED_SECTIONS;

const Icon: Component<{ path: string }> = (props) => (
  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d={props.path} />
  </svg>
);


export default function InboxView() {
  const { t } = useI18n();
  const auth = useAuth();
  const installedApps = useInstalledApps();
  const location = useLocation();
  const online = useOnlineStatus();

  const activeKey = createMemo(
    () => location.pathname.replace(/^\/inbox\/?/, "").replace(/\/$/, "") || "all",
  );

  // The filter panel's URL params, plus any operators typed into its search
  // box (`from:alice is:liked budget`) — typed ones win, being the more specific.
  const [searchParams] = useSearchParams();
  const [reloadKey, setReloadKey] = createSignal(0);
  const [reading, setReading] = createSignal(false);
  const params = createMemo<Record<string, string>>(() => {
    const url: Record<string, string> = {};
    for (const [k, v] of Object.entries(searchParams)) {
      const s = Array.isArray(v) ? v[0] : v;
      if (s) url[k] = s;
    }
    // xchan_label is the panel's display name for cid/gid; event/poll become verb.
    const { search, xchan_label: _l, event: _e, poll: _p, ...rest } = url;
    const verb = postTypeVerb(url);
    return { ...rest, ...(verb && { verb }), ...parseQuery(search ?? "").params };
  });
  // `author` and `unread` are MessageList's own props (HQ's cards use the first
  // and the second is thread-aware); everything else rides through as filters.
  const filters = createMemo(() => {
    const { author: _a, unread: _u, ...rest } = params();
    return activeKey() === RSS_KEY ? { ...rest, net: "rss" } : rest;
  });

  // counts=1 also carries the per-feed unread totals in `meta`, so the whole
  // sidebar - folders and feeds - is one request, shared with HQ's Folders tab.
  const [folderData, { refetch: refetchFolders }] = createFolderCounts();
  // Live layer: a DM (unread direct) or an arriving item (filing rules may put
  // it in a folder) refreshes the counts, debounced so a burst is one request.
  let liveSoon: ReturnType<typeof setTimeout> | undefined;
  const offLive = liveSubscribeUser((f) => {
    if (f.type !== "dm" && f.type !== "item") return;
    clearTimeout(liveSoon);
    liveSoon = setTimeout(() => void refetchFolders(), 1500);
  });
  onCleanup(() => { offLive(); clearTimeout(liveSoon); });

  const folderNames = createMemo(() => (folderData()?.folders ?? []).map((f) => f.name));

  // Syncing a large mailbox is minutes of background requests, so it belongs
  // to this module alone: it starts when the inbox is opened and the flag stops
  // body warming again as soon as you navigate away. syncInbox itself throttles
  // repeat runs, so moving between sections doesn't re-walk every feed.
  onSettled(() => {
    setInboxActive(true);
    void syncInbox();
  });
  onCleanup(() => setInboxActive(false));

  const selection = createMemo<{ type: FeedType; file: string }>(() => {
    const key = activeKey();
    if (key.startsWith(FOLDER_PREFIX))
      return { type: "folder", file: decodeURIComponent(key.slice(FOLDER_PREFIX.length)) };
    return { type: feedSections().find((s) => s.key === key)?.type ?? "", file: "" };
  });

  // Only DMs get an unread badge — the all-messages count was every delivered
  // post and stayed permanently lit.
  const feedBadge = (type: MessageType) =>
    type === "direct" ? folderData()?.unread_direct ?? 0 : 0;

  // Folder rows register as drop targets from their ref; a ref callback has
  // no owner in Solid 2 (onCleanup there throws), so unregister them here.
  const dropTargets: (() => void)[] = [];
  onCleanup(() => dropTargets.forEach((off) => off()));
  const items = createMemo<SubPageItem[]>(() => [
    ...feedSections().map((s, i, all) => ({
      path: s.key,
      label: () =>
        s.key === RSS_KEY ? t("hq.rss_feed") : t((s.type === "" ? "hq.inbox_feed" : FEED_META[s.type].titleKey) as Parameters<typeof t>[0]) as string,
      icon: s.key === RSS_KEY ? <MdOutlineRss_feed size={16} /> : <Icon path={TYPE_ICON_PATH[s.type]} />,
      trailing: <CountBadge n={feedBadge(s.type)} />,
      dividerAfter: i === all.length - 1,
    })),
    ...(folderData()?.folders ?? []).map((f, i, all) => ({
      path: `${FOLDER_PREFIX}${encodeURIComponent(f.name)}`,
      dividerAfter: i === all.length - 1,
      label: f.name,
      icon: <Icon path={f.name === TRASH ? TRASH_ICON : FOLDER_ICON_PATH} />,
      trailing: <CountBadge n={f.unread} />,
      // Outlined while a drag is in flight, filled once the pointer is over it -
      // without that there is no way to tell where a message would land.
      highlight: hoverFolder() === f.name,
      dropTarget: !!dragPreview(),
      // Registers the row as a drop target, so a message can be dragged from
      // the list straight onto the folder.
      ref: (el: HTMLElement) => { dropTargets.push(registerDropTarget(f.name, el)); },
    })),
    // Not a feed — every message filter that decides what reaches this channel.
    {
      path: "rules",
      label: () => t("filters.rules_title") as string,
      icon: <MdOutlineFilter_alt size={16} />,
    },
  ]);

  const [emptying, setEmptying] = createSignal(false);
  const trashCount = () =>
    (folderData()?.folders ?? []).find((f) => f.name === TRASH)?.count ?? 0;

  async function doEmptyTrash() {
    const n = trashCount();
    // Irreversible and bulk — confirm, the same way the files module does.
    if (!confirm(t("hq.empty_trash_confirm", { count: String(n) }) as string)) return;
    setEmptying(true);
    try {
      const deleted = await emptyFolder(TRASH);
      toast.success(t("hq.emptied_trash", { count: String(deleted) }) as string);
    } finally {
      setEmptying(false);
      refresh();
    }
  }

  function refresh() {
    void syncInbox(true);
    void refetchFolders();
    setReloadKey((n) => n + 1);
  }

  // Inside a section on mobile the sidebar (and its compose buttons) is
  // hidden, so they and Empty trash go to the floating button and ⋮, under the
  // section's name.
  const mobileActions = useMobileActions();
  const sectionLabel = () => {
    const l = items().find((i) => i.path === activeKey())?.label;
    return typeof l === "function" ? l() : l;
  };

  const compose = (kind: "post" | "dm") =>
    openComposer({
      kind,
      scope: `${kind}:new`, fresh: true,
      title: t(kind === "post" ? "editor.new_post" : "editor.dm_new_message") as string,
      props: { profileUid: auth()?.uid ?? 0 },
    });

  return (
    <SubPageLayout
      base="/inbox"
      help={(p) => (p === "rules" ? "inbox.message_rules" : "inbox")}
      sidebarHeader={
        <div class="flex items-center gap-1.5">
          {/* Post has no routed module of its own — gate on the raw app,
              as QuickComposeWidget does. */}
          <Show when={isAppInstalled(installedApps(), "/rpost")}>
            <button
              type="button"
              onClick={() => compose("post")}
              title={t("hq.new_post")}
              aria-label={t("hq.new_post")}
              class={COMPOSE_BTN}
            >
              <MdOutlineEdit size={18} />
            </button>
          </Show>
          <button
            type="button"
            onClick={() => compose("dm")}
            title={t("hq.new_dm")}
            aria-label={t("hq.new_dm")}
            class={COMPOSE_BTN}
          >
            <MdOutlineMail size={18} />
          </button>
        </div>
      }
      items={items()}
      activeKey={activeKey()}
      contentClass="flex-1 min-w-0 flex flex-col"
    >
      <PageActions mobileOnly label={sectionLabel()} actions={[
        { label: t("hq.new_dm"), icon: MdOutlineMail, onClick: () => compose("dm"), primary: true, iconOnly: true },
        { label: t("hq.new_post"), icon: MdOutlineEdit, onClick: () => compose("post"), show: isAppInstalled(installedApps(), "/rpost") },
        { label: emptying() ? t("hq.emptying") : t("hq.empty_trash"), icon: MdOutlineDelete, onClick: () => void doEmptyTrash(),
          disabled: emptying() || trashCount() === 0, show: selection().file === TRASH },
      ]} />
      <Show when={activeKey() !== "rules"} fallback={<RulesPane />}>
      {/* Bounded height: MessageList scrolls its own body and paginates on
          scroll, so it needs a container that doesn't grow with its content.
          Kept as tall as the chrome allows — the reader fills this same box. */}
      <div
        // Reading panel, like a webpage — readable over a wallpaper.
        class={[`hz-inbox ${cardClass()} flex flex-col overflow-hidden`, { "h-[calc(100dvh-13.375rem-var(--hz-frame))] md:h-[calc(100dvh-10.625rem-var(--hz-frame))] lg:h-[calc(100dvh-8rem-var(--hz-frame))] min-h-[20rem]": !reading() }]}
      >
        <div class="px-4 py-1.5 shrink-0 flex items-center justify-end gap-2 border-b border-rim">
          <Show when={!online()}>
            <Badge size="sm" class="shrink-0">
              {t("layout.offline")}
            </Badge>
          </Show>

          <Show when={selection().file === TRASH && !mobileActions()}>
            <button
              type="button"
              onClick={() => void doEmptyTrash()}
              disabled={emptying() || trashCount() === 0}
              class="shrink-0 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors
                     bg-overlay text-muted hover:bg-elevated hover:text-danger-txt
                     disabled:opacity-40 disabled:hover:bg-overlay disabled:hover:text-muted"
            >
              {emptying() ? t("hq.emptying") : t("hq.empty_trash")}
            </button>
          </Show>

          <Show when={syncProgress()?.total}>
            <span class="shrink-0 text-[0.625rem] text-muted tabular-nums">
              {syncProgress()!.done}/{syncProgress()!.total}
            </span>
          </Show>
          <button
            type="button"
            onClick={refresh}
            title={syncProgress() ? t("hq.syncing_offline") : t("hq.refresh")}
            class="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-muted hover:bg-overlay hover:text-txt"
          >
            {/* Spins while syncInbox walks the feeds and stores bodies. */}
            <span class={["block", { "animate-spin": !!syncProgress() }]}>
              <Icon path="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </span>
          </button>
        </div>

        {/* Offline sync progress: pulses while the feed indexes refresh (size
            unknown), then fills as message bodies are stored. */}
        <Show when={syncProgress()}>
          {(p) => (
            <ProgressBar
              label={t("hq.syncing_offline")}
              value={p().done}
              max={p().total || undefined}
              indeterminate={!p().total}
              size="xs"
              class="shrink-0"
            />
          )}
        </Show>

        <MessageList
          type={selection().type}
          file={selection().file}
          authorFilter={params().author ?? ""}
          reloadKey={reloadKey()}
          actions
          selectable
          reader
          onReaderChange={setReading}
          folders={folderNames()}
          unread={params().unread === "1"}
          filters={filters()}
        />

        {/* What the keys do to the focused row, with your own keys. */}
        <p class="hz-inbox-keys hidden md:block shrink-0 px-3.5 py-1 text-[0.625rem] text-muted border-t border-rim truncate">
          <For each={liveHints(reading() ? ["inbox", "list", "reader"] : ["inbox", "list"])}>
            {(h) => (
              <span class="mr-3">
                <kbd class="font-mono text-txt">{h.keys.map(keyLabel).join("/")}</kbd>{" "}
                {t(h.hint as Parameters<typeof t>[0])}
              </span>
            )}
          </For>
        </p>

        {/* Drag chip. Portalled so the list's own overflow can't clip it, and
            pointer-events-none so it never becomes the drop target itself. */}
        <Show when={dragPreview()}>
          {(d) => (
            <Portal mount={topLayer()}>
              <div
                class="fixed z-[60] pointer-events-none px-2.5 py-1.5 rounded-lg shadow-xl
                       bg-accent text-accent-fg text-xs font-medium max-w-[14rem] truncate"
                style={{ left: `${d().x + 12}px`, top: `${d().y + 12}px` }}
              >
                {d().count > 1 ? t("hq.n_selected", { count: String(d().count) }) : d().label}
              </div>
            </Portal>
          )}
        </Show>
      </div>
      </Show>
    </SubPageLayout>
  );
}
