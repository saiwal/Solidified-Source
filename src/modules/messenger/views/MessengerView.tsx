// src/modules/messenger/views/MessengerView.tsx
//
// DMs and chatrooms in one split view, for one channel. The url is the selection:
//   /messenger/:nick[/dm]                   DM list
//   /messenger/:nick/dm/:people[/:uuid]     a person's threads / one thread
//   /chat/:nick                             room list
//   /chat/:nick/new                         create a room (owner)
//   /messenger/:you/remote/:bookmarkId      a bookmarked room on another hub
//                                           (through the ChatFed proxy; your sidebar stays)
//   /chat/:nick/:roomId                     a room (core's room url, so
//                                           invites and bookmarks land here)
//   /messenger/:nick/matrix[/…]             Matrix (own mailbox only; see matrix/MatrixParts.tsx)
// The old /messenger/:nick/dms/… and /messenger/:nick/rooms/… urls redirect.
// On your own nick it's your mailbox, rooms and bookmarks. On another channel
// (local or remote visitor) it's your DMs with that channel and the rooms it
// lets you into. Desktop shows list + pane side by side; below md, one at a time.
import { For, Match, Show, Loading, Switch, createEffect, createMemo, createSignal, lazy, onSettled, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useLocation, useNavigate } from "@solidjs/router";
import { useInfiniteQuery } from "@utsukta/spa-core/lib/query";
import { liveOpen, liveSubscribeUser } from "@utsukta/spa-core/lib/live";
import { queryClient } from "@utsukta/spa-core/lib/query-client";
import { useI18n } from "@utsukta/spa-core/i18n";
import { fetchMessages } from "@utsukta/spa-core/lib/message-store";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { currentNick, useAuth } from "@utsukta/spa-core/store/auth-store";
import { setPathSubject } from "@utsukta/spa-core/store/site-config";
import { MdFillChat, MdFillPeople, MdFillPush_pin, MdOutlineAdd, MdOutlineDelete, MdOutlinePush_pin, MdOutlineSearch } from "solid-icons/md";
import { Menu, MenuItem } from "@ui/Menu";
import { fetchRooms, setRoomPush } from "@/modules/chat/api";
import { PushMenuItem } from "@/modules/chat/PushToggle";
import RemoteHubIcon from "@/modules/chat/RemoteHubIcon";
import { addChatBookmark, setChatPush, bookmarkIdForRoom, bookmarks, loaded as bookmarksLoaded, isRoomBookmarked, loadChatBookmarks, remoteRoomOf, removeChatBookmark } from "@/modules/chat/bookmarks";
import { isChatUnread, isRemoteChatUnread, markRemoteChatSeen } from "@/modules/chat/unread";
import { BookmarkedRoomsList, type BookmarkRowParts } from "@/modules/chat/widgets/BookmarkedRoomsWidget";
import type { ChatBookmark } from "@/modules/chat/bookmarks";
import NewRoomForm from "@/modules/chat/NewRoomForm";
import { deleteChatRoom } from "@/modules/chat/store";
import { groupThreads, groupName, groupMatches, shortTime, type DmGroup } from "../dms";
import DmPane, { PinButton, decodeHtmlEntities, toRecipient } from "../DmPane";
import { usePins, setPinned } from "../pins";
import { toast } from "@utsukta/spa-core/store/toast";
import { matrixEnabled, matrixUnread } from "../matrix-session";
import NewDmPane from "../NewDmPane";
import RoomPane from "../RoomPane";
import { Button } from "@ui/Button";
import PageActions from "@/shared/views/layout/PageActions";
import { Card } from "@ui/Card";
import { Tabs } from "@ui/Tabs";
import { CountBadge } from "@ui/Badge";
import { Avatar } from "@ui/Avatar";
import { EmptyState } from "@ui/EmptyState";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";

// The Matrix tab: one lazy chunk (the SDK + crypto wasm come with it), loaded
// only when the tab opens. HEAVY_TOOLS in build-sw.mjs keeps it out of the precache.
const matrixParts = () => import("../matrix/MatrixParts");
const MatrixList = lazy(() => matrixParts().then((m) => ({ default: m.MatrixList })));
const MatrixPane = lazy(() => matrixParts().then((m) => ({ default: m.MatrixPane })));

/** A row holding a link plus a pin button beside it. */
// hz-msgr-*: hooks for overlay themes (gazette's correspondence register).
const pinRowClass = (active: boolean) =>
  `hz-msgr-row ${active ? "is-active " : ""}group flex items-center gap-1 pl-3 pr-1 transition-colors ${active ? "bg-elevated" : "hover:bg-elevated/60"}`;

/** One room row — the same for your rooms and your pinned (bookmarked) ones. */
function RoomRow(props: {
  active: boolean;
  name: string;
  unread: boolean;
  /** People in the room now; absent for a room on another hub. */
  count?: number;
  /** Url of a room on another hub (no head count; marked with a server icon naming the hub). */
  remoteUrl?: string;
  onOpen: () => void;
  /** The row's actions (push, pin, delete): MenuItems in a ⋯ menu, so the row keeps only the count. */
  menu?: JSX.Element;
}) {
  const { t } = useI18n();
  return (
    <div class={pinRowClass(props.active)}>
      <button
        type="button"
        onClick={props.onOpen}
        aria-current={props.active ? "true" : undefined}
        class="hz-item flex-1 min-w-0 flex items-center gap-3 py-2.5 text-left"
      >
        <div class="hz-msgr-badge w-10 h-10 rounded-full bg-accent-muted text-accent flex items-center justify-center shrink-0">
          <MdFillChat size={18} />
        </div>
        <span class={["hz-msgr-name flex-1 min-w-0 text-sm text-txt truncate", { "font-semibold": props.unread }]}>{props.name}</span>
        <Show when={props.unread}>
          <span class="hz-msgr-unread w-2 h-2 rounded-full bg-accent shrink-0" role="img" aria-label={t("chat.unread") as string} />
        </Show>
        <Show
          when={!props.remoteUrl}
          fallback={<RemoteHubIcon url={props.remoteUrl!} />}
        >
          <span class="hz-msgr-time flex items-center gap-1 text-xs text-muted tabular-nums shrink-0">
            <MdFillPeople size={14} />
            {props.count ?? "–"}
          </span>
        </Show>
      </button>
      <Show when={props.menu}>
        <Menu label={t("layout.more") as string} placement="bottom-end" class="w-72">{props.menu}</Menu>
      </Show>
    </div>
  );
}

/** A pinned room: its live state from the owning channel's room list (the
 *  same cached query the chat widgets use), or the bookmark's own for
 *  another hub's room. */
function PinnedRoomRow(props: { bm: ChatBookmark; parts: BookmarkRowParts; active: boolean; onOpen?: () => void }) {
  const { t } = useI18n();
  const [list] = createQueryResource("chat-rooms", () => props.parts.room?.nick ?? null, fetchRooms);
  const room = () => (list.error ? undefined : list()?.rooms.find((r) => r.id === props.parts.room?.id));
  return (
    <RoomRow
      active={props.active}
      name={props.bm.title}
      remoteUrl={props.parts.room ? undefined : props.bm.url}
      unread={props.parts.room ? !!room() && isChatUnread(props.parts.room.nick, room()!) : isRemoteChatUnread(props.bm)}
      count={room()?.in_room}
      onOpen={props.onOpen ?? props.parts.open}
      menu={<>
        <PushMenuItem on={!!props.bm.push} set={(on) => setChatPush(props.bm.id, on)} />
        <MenuItem icon={<MdOutlinePush_pin class="w-4 h-4" />} onClick={props.parts.remove}>{t("messenger.unpin")}</MenuItem>
      </>}
    />
  );
}

export default function MessengerView() {
  const { t, locale } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useAuth();

  const path = createMemo(() => location.pathname.split("/").filter(Boolean).map(decodeURIComponent));
  // The url's channel: whose room is open.
  const urlNick = () => path()[1] ?? "";
  // Whose lists the sidebar shows. A room you pinned on another channel here
  // opens at /chat/<their nick>/<id>, but the sidebar stays yours (as for a
  // room on another hub); browsing their /chat pages still shows theirs.
  const nick = () => {
    const p = path(), me = currentNick();
    return auth()?.isLocal && me && p[0] === "chat" && p[1] !== me && Number(p[2]) && isRoomBookmarked(p[1], Number(p[2]))
      ? me : urlNick();
  };
  // …and so does the rest of the page (theme, widget layout, nav): yours.
  createEffect(() => [location.pathname, nick() !== urlNick() ? nick() : ""] as const,
    ([p, n]) => { setPathSubject(p, n); });
  // Bare /messenger: your own.
  createEffect(() => (nick() ? null : currentNick()), (n) => { if (n) navigate(`/messenger/${n}`, { replace: true }); });
  const base = () => `/messenger/${encodeURIComponent(nick())}`;
  const chatBase = () => `/chat/${encodeURIComponent(nick())}`;
  // Normalised selection: ["dm", …] or ["rooms"[, "new" | roomId]].
  const segs = () => (path()[0] === "chat" ? ["rooms", ...path().slice(2)] : path().slice(2));
  // Old urls (pins, history): /dms/… → /dm/…, /rooms[/new] → /chat/:nick[/new],
  // /rooms/:room/:roomId → /chat/:room/:roomId.
  createEffect(path, (p) => {
    if (p[0] !== "messenger") return;
    const rest = p.slice(3).map(encodeURIComponent).join("/");
    const n = encodeURIComponent(p[1] ?? "");
    if (p[2] === "dms") navigate(`/messenger/${n}/dm${rest ? `/${rest}` : ""}`, { replace: true });
    else if (p[2] === "rooms") navigate(p.length > 4 ? `/chat/${rest}` : `/chat/${n}${rest ? `/${rest}` : ""}`, { replace: true });
  });
  const isOwner = () => !!auth()?.isLocal && nick() === currentNick();
  const urlTab = () => (segs()[0] === "rooms" || segs()[0] === "remote" ? "rooms" : segs()[0] === "matrix" ? "matrix" : "dms");
  // Local, so flipping tabs keeps the open conversation; follows the url.
  const [pickedTab, setTab] = createSignal<"dms" | "rooms" | "matrix">(() => urlTab());
  const selected = () => segs().length > 1;
  const [query, setQuery] = createSignal("");

  // ── DMs ──
  const dms = useInfiniteQuery(() => ({
    queryKey: ["messenger-dms", nick()],
    queryFn: ({ pageParam }) => untrack(() => fetchMessages({
      offset: pageParam, type: "direct", file: "", search: "",
      channel: isOwner() ? undefined : nick(),
    })),
    enabled: !!nick(),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset >= 0 ? last.offset : undefined),
    refetchInterval: liveOpen() ? 120_000 : 30_000,
  }));
  // Live: any DM sent or received refreshes the conversation list now.
  onSettled(() => liveSubscribeUser((f) => {
    if (f.type === "dm") void queryClient.invalidateQueries({ queryKey: ["messenger-dms"] });
  }));
  // ponytail: search filters the loaded pages only; use hq-messages `author` if that falls short.
  const allGroups = createMemo(() => groupThreads(dms.data?.pages.flatMap((p) => p.entries) ?? []));
  const groups = () => allGroups().filter((g) => groupMatches(g, query()));

  // ── Pins: conversations bookmarked from here, listed first ──
  const pins = usePins(base);
  const pinFor = (key: string) => pins.data?.find((p) => p.key === key);
  const pinnedGroups = () =>
    (pins.data ?? [])
      .map((p) => ({ pin: p, g: allGroups().find((g) => g.key === p.key) }))
      // A pinned conversation not on the loaded pages still lists, by its title.
      .filter(({ pin, g }) => (g ? groupMatches(g, query()) : pin.title.toLowerCase().includes(query().toLowerCase())));
  const unpinnedGroups = () => groups().filter((g) => !pinFor(g.key));
  const togglePin = (key: string, title: string) =>
    setPinned(base(), key, title, pinFor(key)).catch((e) => toast.error((e as Error).message));

  // ── Rooms: the channel's (the API filters by the viewer's permissions).
  // On your own, your bookmarked rooms (here or on other hubs) are its
  // pinned section, and a bookmarked room of yours is listed only there. ──
  const [own] = createQueryResource("chat-rooms", () => nick() || null, fetchRooms, { keepPrevious: false }); // pinned and deleted by nick + id
  onSettled(() => { if (auth()?.isLocal) void loadChatBookmarks(); });
  const matches = (name: string) => name.toLowerCase().includes(query().toLowerCase());
  const ownRooms = () =>
    (own.error ? [] : own()?.rooms ?? []).filter((r) => matches(r.name) && !(isOwner() && isRoomBookmarked(nick(), r.id)));
  const pinnedRooms = () => (isOwner() ? bookmarks().filter((bm) => matches(bm.title)) : []);
  async function toggleRoomPin(roomId: number, name: string) {
    const id = bookmarkIdForRoom(nick(), roomId);
    if (id) await removeChatBookmark(id);
    else await addChatBookmark(nick(), roomId, name);
  }
  // Rooms (tab + switcher) only when this channel has the Chatrooms app — the
  // same gate core's /chat uses. Unknown (loading) or an error counts as off,
  // so the switcher never flashes in and out. `tab()` folds the gate in, so
  // every caller below stays DMs-only while rooms are off.
  // Your pinned rooms count too: joining someone's room needs no app of your own.
  const roomsOn = () => (!own.error && own()?.chatrooms_installed === true) || (isOwner() && bookmarks().length > 0);
  // Matrix: your own mailbox only (the login lives in this browser, per
  // channel), and only with the Matrix app on in Settings → Integrations.
  const matrixOn = () => isOwner() && matrixEnabled();
  const tab = () => {
    const p = pickedTab();
    if (p === "matrix") return matrixOn() ? "matrix" : "dms";
    return roomsOn() ? p : "dms";
  };
  // A /rooms url on a channel without the app: back to its DMs. Waits for this
  // nick's own answer (`loading` covers a previous channel's placeholder data).
  createEffect(() => !own.loading && (!auth()?.isLocal || bookmarksLoaded()) && !roomsOn() && segs()[0] === "rooms", (off) => {
    if (off) navigate(base(), { replace: true });
  });
  const canCreateRoom = () => isOwner() && !own.error && own()?.is_owner && own()?.chatrooms_installed !== false;
  async function dropRoom(roomId: number, name: string) {
    if (!confirm(`${t("chat.delete_room")}: ${name}?`)) return;
    try {
      await deleteChatRoom(nick(), roomId);
      if (segs()[1] === String(roomId)) navigate(chatBase(), { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  // A local visitor can start a DM from their own channel; a remote one sends from their hub.
  const canNewDm = () => !!auth()?.isLocal;

  async function newItem() {
    if (tab() === "rooms") return navigate(`${chatBase()}/new`);
    // Visiting: the DM goes to this channel.
    const ch = isOwner() ? null : await apiFetch(`/spa/profile/${nick()}`).then((r) => r.json()).then((j) => j.data).catch(() => null);
    const to = ch?.channel_hash
      ? [toRecipient({ hash: ch.channel_hash, name: ch.channel_name, addr: ch.xchan_addr || nick(), photo: ch.channel_photo_l })]
      : [];
    navigate(`${base()}/dm/new`, { state: { to } });
  }

  // The "messenger" keys (keymap.json); j/k/enter over the rows and the
  // messages are the universal list keys (hz-item). Edit, react and view
  // image are the focused message's own buttons (data-key).
  // Reply: the open conversation's composer — the last editable field in the pane.
  function focusReply(): boolean | void {
    const fields = document.querySelectorAll<HTMLElement>(
      ".hz-messenger-pane :is([contenteditable]:not([contenteditable='false']), textarea)",
    );
    const field = fields[fields.length - 1];
    if (!field) return false;
    field.focus();
  }
  // r on a focused message replies to it (its reply button quotes it), then
  // writes; with none focused, and i always, it just goes to the reply box.
  function replyToFocused(): boolean | void {
    const btn = (document.activeElement as HTMLElement | null)?.closest(".hz-item")
      ?.querySelector<HTMLElement>('[data-key~="messenger.reply"]');
    btn?.click();
    return focusReply();
  }
  useShortcuts("messenger", () => ({
    // A DM has a reply box only once a thread is picked (/dm/:people/:uuid).
    ...(selected() && segs()[1] !== "new" && (segs()[0] !== "dm" || segs()[2])
      ? { "messenger.reply": replyToFocused, "messenger.input": focusReply }
      : {}),
    ...(selected() ? {
      "messenger.close": () => {
        navigate(tab() === "rooms" ? chatBase() : tab() === "matrix" ? `${base()}/matrix` : base());
      },
    } : {}),
  }));

  const roomActive = (n: string, id: number) => path()[0] === "chat" && n === urlNick() && segs()[1] === String(id);
  // A bookmarked room on another hub, opened in the pane: /messenger/<you>/remote/<bookmark id>.
  const remoteTarget = createMemo(() => {
    if (segs()[0] !== "remote") return null;
    const bm = bookmarks().find((b) => String(b.id) === segs()[1]);
    return bm ? remoteRoomOf(bm) : null;
  });
  const empty = (text: string) => <EmptyState class="px-4">{text}</EmptyState>;
  const section = (text: string) => (
    <p class="hz-msgr-section px-3 pt-2 pb-1 text-[0.6875rem] font-medium uppercase tracking-wider text-muted">{text}</p>
  );
  /** With a dot while something under it is unread. An accessor: a plain value
   *  would rebuild every tab, focus included, whenever it changes. */
  const tabLabel = (text: string, unread: () => boolean) => (
    <span class="inline-flex items-center gap-1.5">
      {text}
      <Show when={unread()}>
        <span class="w-1.5 h-1.5 rounded-full bg-accent in-aria-selected:bg-current" />
      </Show>
    </span>
  );
  const canPin = () => !!auth()?.isLocal;

  // One conversation row. The pin sits beside the link, not inside it.
  const dmRow = (g: DmGroup | undefined, key: string, title: string) => (
    <div class={pinRowClass(segs()[0] === "dm" && segs()[1] === key)}>
      <a
        href={`${base()}/dm/${encodeURIComponent(key)}`}
        aria-current={segs()[0] === "dm" && segs()[1] === key ? "true" : undefined}
        class="hz-item flex-1 min-w-0 flex items-center gap-3 py-2.5"
      >
        <Avatar class="hz-msgr-avatar" src={g?.people[0]?.photo} name={g ? groupName(g) : title} size={10} />
        <div class="flex-1 min-w-0">
          <div class="flex items-baseline gap-2">
            <span class={["hz-msgr-name flex-1 text-sm text-txt truncate", { "font-semibold": (g?.unread ?? 0) > 0 }]}>{g ? groupName(g) : title}</span>
            <Show when={g}>
              <span class="hz-msgr-time text-[0.6875rem] text-muted shrink-0 tabular-nums">{shortTime(g!.threads[0].created, locale())}</span>
            </Show>
          </div>
          <Show when={g}>
            <div class="flex items-center gap-2">
              <span class="hz-msgr-preview flex-1 text-xs text-muted truncate">
                {g!.threads[0].title || decodeHtmlEntities(g!.threads[0].summary)}
              </span>
              <Show when={g!.threads.length > 1}>
                <span class="text-[0.625rem] text-muted shrink-0 tabular-nums" title={t("messenger.conversations", { n: String(g!.threads.length) }) as string}>
                  ×{g!.threads.length}
                </span>
              </Show>
              <CountBadge n={g!.unread} />
            </div>
          </Show>
        </div>
      </a>
      <Show when={canPin()}>
        <PinButton pinned={!!pinFor(key)} onClick={() => void togglePin(key, g ? groupName(g) : title)} />
      </Show>
    </div>
  );

  return (
    <div class="flex flex-col gap-4 h-[calc(100dvh-10.625rem-var(--hz-frame))] lg:h-[calc(100dvh-8rem-var(--hz-frame))] min-h-[20rem]">
    {/* The title row of a header widget (as in Cards), and named like one so the
        themes that dock it do so here too. It's in the view because the tab is
        the view's own state. On a phone it goes with the list. */}
    <div data-widget="messenger.header" class={["shrink-0", { "hidden md:block": selected() }]}>
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h1 class="hz-module-title text-xl font-bold text-txt">{t("nav.messenger")}</h1>
        <Show when={roomsOn() || matrixOn()}>
          <Tabs
            label={t("nav.messenger")}
            class="mx-auto"
            value={tab()}
            onChange={setTab}
            items={[
              { value: "dms" as const, label: tabLabel(t("messenger.tab_dms"), () => groups().some((g) => g.unread)) },
              ...(roomsOn() ? [{ value: "rooms" as const, label: t("messenger.tab_rooms") }] : []),
              ...(matrixOn() ? [{ value: "matrix" as const, label: tabLabel(t("matrix.title"), () => matrixUnread() > 0) }] : []),
            ]}
          />
        </Show>
      </div>
    </div>
    <Card class="hz-messenger flex flex-1 min-h-0 overflow-hidden">
      {/* ── List ── */}
      <aside
        class={["hz-msgr-list flex-col w-full md:w-72 lg:w-80 shrink-0 md:border-r border-rim min-h-0", { "hidden md:flex": selected(), flex: !selected() }]}
      >
        <div class="p-3 shrink-0">
          <label class="hz-msgr-search flex items-center gap-2 px-3 py-1.5 rounded-xl border border-rim focus-within:border-accent">
            <MdOutlineSearch size={18} class="text-muted shrink-0" />
            <input
              type="search"
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
              placeholder={t("messenger.search") as string}
              class="flex-1 min-w-0 bg-transparent text-sm text-txt outline-none"
            />
          </label>
        </div>

        <Show when={tab() === "matrix"}>
          <Loading fallback={<div class="flex-1" />}>
            <MatrixList base={`${base()}/matrix`} query={query()} activeRoom={segs()[0] === "matrix" ? segs()[1] : undefined} />
          </Loading>
        </Show>
        <Show when={tab() !== "matrix"}>
        <div class="flex-1 overflow-y-auto min-h-0">
          <Show when={tab() === "dms"}>
            <Show when={dms.isLoading}>
              <div class="px-3 space-y-3 animate-pulse">
                <For each={[0, 1, 2, 3]}>{() => <div class="h-10 bg-elevated rounded-xl" />}</For>
              </div>
            </Show>
            <Show when={dms.isError && !dms.data}>{empty(t("messenger.load_failed") as string)}</Show>
            <Show when={dms.isSuccess && !groups().length && !pinnedGroups().length}>
              {empty((query() ? t("messenger.no_match") : t("messenger.no_dms")) as string)}
            </Show>
            <Show when={pinnedGroups().length}>
              {section(t("messenger.pinned") as string)}
              <For each={pinnedGroups()}>{({ pin, g }) => dmRow(g, pin.key, pin.title)}</For>
              <Show when={unpinnedGroups().length}>{section(t("messenger.tab_dms") as string)}</Show>
            </Show>
            <For each={unpinnedGroups()}>{(g) => dmRow(g, g.key, groupName(g))}</For>
            <Show when={dms.hasNextPage}>
              <button
                type="button"
                onClick={() => void dms.fetchNextPage()}
                disabled={dms.isFetchingNextPage}
                class="w-full py-3 text-xs text-muted hover:text-txt disabled:opacity-50"
              >
                {t("messenger.load_more")}
              </button>
            </Show>
          </Show>

          <Show when={tab() === "rooms"}>
            {/* Your bookmarked rooms: the Bookmarked Rooms widget's own list. */}
            <Show when={pinnedRooms().length}>
              {section(t("messenger.pinned") as string)}
              <BookmarkedRoomsList
                filter={(bm) => matches(bm.title)}
                row={(bm, parts) => (
                  <PinnedRoomRow
                    bm={bm}
                    parts={parts}
                    active={parts.room ? roomActive(parts.room.nick, parts.room.id) : segs()[0] === "remote" && segs()[1] === String(bm.id)}
                    // Rooms open in the pane here (not in a window); another hub's too, so the sidebar stays yours.
                    onOpen={parts.room ? () => navigate(`/chat/${encodeURIComponent(parts.room!.nick)}/${parts.room!.id}`) : !remoteRoomOf(bm) ? undefined : () => { markRemoteChatSeen(bm); navigate(`${base()}/remote/${bm.id}`); }}
                  />
                )}
              />
            </Show>
            <Show when={ownRooms().length}>
              {section((isOwner() ? t("messenger.my_rooms") : t("messenger.tab_rooms")) as string)}
              <For each={ownRooms()}>
                {(r) => (
                  <RoomRow
                    active={roomActive(nick(), r.id)}
                    name={r.name}
                    unread={isChatUnread(nick(), r)}
                    count={r.in_room}
                    onOpen={() => navigate(`${chatBase()}/${r.id}`)}
                    menu={<>
                      <Show when={auth()?.isLocal}>
                        <PushMenuItem on={!!r.push} set={(on) => setRoomPush(nick(), r.id, on)} />
                      </Show>
                      <Show when={canPin()}>
                        <MenuItem icon={isRoomBookmarked(nick(), r.id) ? <MdOutlinePush_pin class="w-4 h-4" /> : <MdFillPush_pin class="w-4 h-4" />} onClick={() => void toggleRoomPin(r.id, r.name)}>
                          {t(isRoomBookmarked(nick(), r.id) ? "messenger.unpin" : "messenger.pin")}
                        </MenuItem>
                      </Show>
                      <Show when={isOwner()}>
                        <MenuItem danger icon={<MdOutlineDelete class="w-4 h-4" />} onClick={() => void dropRoom(r.id, r.name)}>{t("chat.delete_room")}</MenuItem>
                      </Show>
                    </>}
                  />
                )}
              </For>
            </Show>
            <Show when={!own.loading && !ownRooms().length && !pinnedRooms().length}>
              {empty((query() ? t("messenger.no_match") : t("messenger.no_rooms")) as string)}
            </Show>
          </Show>
        </div>

        {/* In a conversation on mobile the list (and this button) is hidden,
            so it moves to the floating button there. */}
        <PageActions mobileOnly actions={[{
          label: tab() === "dms" ? t("messenger.new_dm") : t("messenger.new_room"),
          icon: MdOutlineAdd, onClick: () => void newItem(), primary: true,
          show: selected() && (tab() === "dms" ? canNewDm() : canCreateRoom()),
        }]} />
        <Show when={tab() === "dms" ? canNewDm() : canCreateRoom()}>
          <div class="p-3 border-t border-rim shrink-0">
            <Button class="w-full" onClick={() => void newItem()}>
              <MdOutlineAdd size={18} />
              {tab() === "dms" ? t("messenger.new_dm") : t("messenger.new_room")}
            </Button>
          </div>
        </Show>
        </Show>
      </aside>

      {/* ── Conversation ── */}
      <main class={["hz-messenger-pane flex-1 min-w-0 flex-col min-h-0", { "hidden md:flex": !selected(), flex: selected() }]}>
        <Switch fallback={
          <div class="hz-msgr-empty flex-1 flex flex-col items-center justify-center gap-2 text-muted">
            <MdFillChat size={40} class="opacity-40" />
            <p class="text-sm">{t("messenger.select")}</p>
          </div>
        }>
          <Match when={segs()[0] === "matrix" && segs()[1] && matrixOn()}>
            <Loading fallback={<div class="flex-1" />}>
              <MatrixPane base={`${base()}/matrix`} segs={segs().slice(1)} />
            </Loading>
          </Match>
          <Match when={segs()[0] === "dm" && segs()[1] === "new" && auth()?.isLocal}>
            {/* Keyed on the navigation's state: each "new message" starts fresh. */}
            <Show when={location.state || "blank"} keyed>{(_s) => <NewDmPane base={base()} />}</Show>
          </Match>
          <Match when={segs()[0] === "dm" && segs()[1]}>
            <DmPane base={base()} channel={isOwner() ? undefined : nick()} groupKey={segs()[1]} uuid={segs()[2]} />
          </Match>
          <Match when={segs()[0] === "rooms" && segs()[1] === "new" && isOwner()}>
            <div class="flex-1 overflow-y-auto p-4">
              <NewRoomForm
                nick={nick()}
                onCreated={(room) => navigate(`${chatBase()}/${room.id}`)}
                onCancel={() => navigate(chatBase())}
              />
            </div>
          </Match>
          <Match when={remoteTarget() && `remote/${segs()[1]}`} keyed>
            {/* Keyed on the bookmark id, not the target object: the bookmark list
                refreshes every minute, and a new object must not rejoin the room.
                One read per session, so untracked. */}
            {(_key) => {
              const r = untrack(remoteTarget)!;
              const title = untrack(() => bookmarks().find((b) => String(b.id) === segs()[1])?.title);
              return <RoomPane back={base()} nick={r.nick} roomId={r.roomId} remote={r.remote} title={title} />;
            }}
          </Match>
          <Match when={segs()[0] === "rooms" && Number(segs()[1]) && `${urlNick()}/${segs()[1]}`} keyed>
            {/* Keyed: a different room is a new session (leave old, join new). */}
            {(_key) => <RoomPane back={chatBase()} nick={urlNick()} roomId={Number(segs()[1])} />}
          </Match>
        </Switch>
      </main>
    </Card>
    </div>
  );
}
