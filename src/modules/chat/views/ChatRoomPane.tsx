// src/modules/chat/views/ChatRoomPane.tsx
//
// A joined room's body: toolbar, owner editors, messages and composer. Framed
// by ChatWindow (a ModalHost window) or embedded inline by Messenger; the
// caller owns the room session, so its header can show the room's name.
import { createEffect, createSignal, For, Show, createMemo, onSettled, useContext, untrack, flush } from "solid-js";
import { persistedSignal } from "@utsukta/spa-core/lib/persisted";
import { useI18n } from "@utsukta/spa-core/i18n";
import { chooseChatStatus, myStatus, type createRoomSession } from "../store";
import {
	loadChatBookmarks,
	isRoomBookmarked,
	bookmarkIdForRoom,
	addChatBookmark,
	removeChatBookmark,
	bookmarks,
	setChatPush,
} from "../bookmarks";
import { fetchRooms, setRoomPush } from "../api";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { toast } from "@utsukta/spa-core/store/toast";
import { currentNick, isLocalUser } from "@utsukta/spa-core/store/auth-store";
import { MdFillBookmark, MdFillChat, MdFillLock, MdFillLock_open, MdFillPeople, MdOutlineBookmark_border, MdOutlineLogout, MdOutlineNotifications_active, MdOutlineNotifications_off, MdOutlineTimer, MdOutlineVolume_up } from "solid-icons/md";
import ChatComposer from "../ChatComposer";
import { uploadChatMedia } from "../chatAttach";
import DOMPurify from "dompurify";
import { sanitizeHtml } from "@utsukta/spa-core/lib/sanitize";
import { decryptPayload, getPayloadHint } from "@utsukta/spa-core/lib/postCrypto";
import { bbcodeDisplay } from "@utsukta/spa-core/lib/renderBody";
import { Dynamic, Portal, type JSX } from "@solidjs/web";
import { topLayer } from "@utsukta/spa-core/lib/top-layer";
import { createPopover } from "@utsukta/spa-core/lib/createPopover";
import AclPicker, { entryKey, aclModeFrom, aclEntryKeys, aclPayload, fetchAclNames, type AclMode, type AclEntry } from "@/shared/editor/components/AclPicker";
import { useNavViewer } from "@utsukta/spa-core/store/nav-store";
import { ComposerFrameContext, openChat, openRemoteChat } from "@/shared/views/modal-host";
import { alertNewMessage, chatNotifyMode, cycleChatNotify, setChatNotify, NEXT_MODE } from "../notify";
import { Button, IconButton, buttonClass } from "@ui/Button";
import { Input } from "@ui/Field";
import { Avatar } from "@ui/Avatar";
import { LoadMore } from "@ui/LoadMore";
import AuthorPopover from "@/shared/stream/components/AuthorPopover";

/** The pane's width from which who's-here is a side column rather than a dropdown. */
const PEOPLE_COLUMN_MIN_PX = 520;
/** Column shown or folded, per device (all rooms). */
const [peopleColumn, setPeopleColumn] = persistedSignal("hz-chat-people", true, (raw) => raw === "1", (v) => (v ? "1" : "0"));

/** Chat timestamps are UTC "YYYY-MM-DD HH:MM:SS". */
const chatDate = (created: string) => new Date(created.replace(" ", "T") + "Z");

export type RoomSession = ReturnType<typeof createRoomSession>;

/** `lead`: the caller's back button/name, set at the toolbar's start (Messenger) — one row, no header above. */
export default function ChatRoomPane(props: { nick: string; roomId: number; room: RoomSession; onClose: () => void; lead?: JSX.Element }) {
	const { t, locale } = useI18n();

	/** "Today" / "Yesterday" in the UI language, else a short date. */
	function dayLabel(d: Date): string {
		const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
		const diff = Math.round((startOf(d) - startOf(new Date())) / 86_400_000);
		if (diff === 0 || diff === -1) {
			const s = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(diff, "day");
			return s.charAt(0).toUpperCase() + s.slice(1);
		}
		return d.toLocaleDateString(locale(), {
			weekday: "short",
			day: "numeric",
			month: "short",
			...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
		});
	}
	const frame = useContext(ComposerFrameContext);
	const room = props.room;

	const presencePop = createPopover({ placement: "bottom-end" });
	const [expireEditing, setExpireEditing] = createSignal(false);
	const [expireUpdating, setExpireUpdating] = createSignal(false);
	const [expireCustomMode, setExpireCustomMode] = createSignal(false);
	const [expireCustomInput, setExpireCustomInput] = createSignal("60");

	let messagesEl: HTMLDivElement | undefined;

	const isBookmarked = createMemo(() => isRoomBookmarked(props.nick, props.roomId));

	// Load bookmarks once for local users
	createEffect(isLocalUser, (local) => { if (local) loadChatBookmarks(); });

	// Name the minimized pill after the room once it is known.
	createEffect(() => room.name(), (name) => { frame?.setDocTitle(name); });

	async function toggleBookmark() {
		if (isBookmarked()) {
			const id = bookmarkIdForRoom(props.nick, props.roomId);
			if (id) await removeChatBookmark(id);
		} else {
			await addChatBookmark(props.nick, props.roomId, room.name() || t("chat.chatroom") as string);
		}
	}

	// Unread = others' messages newer than the last one on screen. Ids, not a
	// count: the session caps its list, and scrollback prepends to it.
	const [seenId, setSeenId] = createSignal(0);
	createEffect(() => (frame?.mode() === "min" ? null : { last: room.messages().at(-1) }), (at) => {
		if (!at) return;
		setSeenId(at.last ? at.last.id : 0);
		if (at.last) room.markSeen(at.last.created);
	});
	createEffect(
		() => room.messages().filter((m) => m.id > seenId() && m.author_hash !== room.viewerHash()).length,
		(n) => { frame?.setUnread(n); },
	);

	// ── New-message alerts (sound / push / silent, per room) ──
	// A local channel's "push" is the room's Web Push on the hub — the same switch
	// as the room lists' menu and the bookmark bell — so this reads it from there
	// (the room list's `push`, or a remote room's bookmark). A visitor keeps the
	// per-browser modes.
	const [roomList] = createQueryResource("chat-rooms", () => (isLocalUser() && !room.remote ? props.nick : null), fetchRooms);
	const serverPush = () => room.remote
		? !!bookmarks().find((b) => b.url === room.remote!.url)?.push
		: !!roomList()?.rooms.find((r) => r.id === props.roomId)?.push;
	const notifyMode = () => {
		const local = chatNotifyMode(props.nick, props.roomId);
		if (!isLocalUser()) return local;
		return serverPush() ? "push" : local === "sound" ? "sound" : "silent";
	};
	async function cycleNotify() {
		if (!isLocalUser()) return void cycleChatNotify(props.nick, props.roomId);
		const next = NEXT_MODE[notifyMode()];
		if (next === "sound") return setChatNotify(props.nick, props.roomId, "sound");
		setChatNotify(props.nick, props.roomId, "silent");
		const bm = room.remote && bookmarks().find((b) => b.url === room.remote!.url);
		const ok = room.remote
			? !!bm && await setChatPush(bm.id, next === "push")
			: await setRoomPush(props.nick, props.roomId, next === "push");
		// Can't push (no permission/support): sound → silent, skipping push.
		if (!ok && next === "push") toast.error(t("chat.remote_push_failed"));
	}
	const NOTIFY_ICON = {
		sound: MdOutlineVolume_up,
		push: MdOutlineNotifications_active,
		silent: MdOutlineNotifications_off,
	} as const;
	// Only alert for messages newer than what the room loaded with, and only
	// while you aren't looking: tab hidden/unfocused or window minimized.
	let alertedId = -1;
	createEffect(() => ({ msgs: room.messages(), loading: room.loading(), min: frame?.mode() === "min" }), ({ msgs, loading, min }) => {
		if (loading) return;
		const last = msgs.length ? msgs[msgs.length - 1].id : 0;
		if (alertedId === -1) { alertedId = last; return; }
		const fresh = msgs.filter((m) => m.id > alertedId && m.author_hash !== room.viewerHash());
		alertedId = Math.max(alertedId, last);
		const away = document.visibilityState !== "visible" || !document.hasFocus() || min;
		const m = fresh[fresh.length - 1];
		if (!m || !away) return;
		untrack(() => alertNewMessage(notifyMode(), {
			title: `${m.author_name} · ${room.name() || t("chat.chatroom")}`,
			// Plain text for the OS popup: bbcode tags stripped, ciphertext hidden.
			body: m.body.includes("[crypt") ? "🔒" : m.body.replace(/\[[^\]]*\]/g, "").slice(0, 140),
			icon: m.author_avatar,
			onClick: () => (room.remote ? openRemoteChat({ nick: props.nick, roomId: props.roomId, remote: room.remote }) : openChat(props.nick, props.roomId)),
		}));
	});

	// Stick to the bottom on new messages, and on restore: a minimized window
	// is display:none, so scrolling it while hidden does nothing. Only while
	// the reader is already at the bottom: a poll must not yank them out of
	// history.
	let pinned = true;
	let lastTop = 0;
	const onScroll = () => {
		if (!messagesEl) return;
		const top = messagesEl.scrollTop;
		pinned = messagesEl.scrollHeight - top - messagesEl.clientHeight < 80;
		// Only on the way up: opening the room also starts at the top, gliding down.
		if (top < lastTop && top < 200) void loadEarlier();
		lastTop = top;
	};
	/** The older page goes in above without moving what's being read. A failure leaves the button to retry. */
	const loadEarlier = () => room.loadEarlier((update) => {
		const el = messagesEl;
		const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
		update();
		flush();
		// "instant": the list has scroll-smooth.
		el?.scrollTo({ top: el.scrollHeight - fromBottom, behavior: "instant" });
	}).catch(() => {});
	createEffect(() => [room.messages(), (() => frame?.mode())()], () => {
		requestAnimationFrame(() => { if (messagesEl && pinned) messagesEl.scrollTop = messagesEl.scrollHeight; });
	});

	// Inline decrypt form for one-off clicks (when no session password is active).
	// On success we write into decryptedBodies so Solid's reactive render handles display,
	// making the result persist through polls / re-renders instead of being wiped by innerHTML.
	function handleBubbleClick(e: MouseEvent) {
		const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-crypt-payload]");
		if (!btn) return;
		e.stopPropagation();

		const payload = btn.dataset.cryptPayload ?? "";
		const msgId   = parseInt(
			(e.currentTarget as HTMLElement).dataset.msgId ?? "",
		);
		const hint = getPayloadHint(payload);

		const form = document.createElement("form");
		form.className = "hz-decrypt-form flex flex-col gap-1.5 mt-1";
		form.innerHTML = `
			<span class="text-[0.6875rem] text-muted">🔒 ${DOMPurify.sanitize(hint || "Enter passphrase")}</span>
			<div class="flex items-center gap-1.5">
				<Input size="sm" class="hz-decrypt-input flex-1" type="password" placeholder="Passphrase" autofocus />
				<Button size="sm" type="submit">
					Decrypt
				</Button>
				<Button variant="ghost" size="sm" class="hz-decrypt-cancel">
					✕
				</Button>
			</div>
			<span class="hz-decrypt-error text-[0.6875rem] text-danger-txt hidden"></span>
		`;

		btn.replaceWith(form);
		form.querySelector<HTMLInputElement>(".hz-decrypt-input")?.focus();
		form.querySelector(".hz-decrypt-cancel")?.addEventListener("click", () => form.replaceWith(btn));

		form.addEventListener("submit", async (ev) => {
			ev.preventDefault();
			const password = form.querySelector<HTMLInputElement>(".hz-decrypt-input")?.value ?? "";
			const submitBtn = form.querySelector<HTMLButtonElement>("button[type=submit]");
			const errorEl   = form.querySelector<HTMLElement>(".hz-decrypt-error");
			if (!password) return;
			if (submitBtn) { submitBtn.textContent = "…"; submitBtn.disabled = true; }

			try {
				const plain = await decryptPayload(payload, password);
				// Store in the signal so Solid's re-render shows decrypted content
				// and polls don't wipe it back to the encrypted button.
				if (!isNaN(msgId))
					setDecryptedBodies((prev) => new Map([...prev, [msgId, plain]]));
			} catch (err) {
				if (errorEl) {
					errorEl.textContent = err instanceof Error ? err.message : "Decryption failed";
					errorEl.classList.remove("hidden");
				}
				if (submitBtn) { submitBtn.textContent = "Decrypt"; submitBtn.disabled = false; }
			}
		});
	}

	async function handleSetExpire(val: number) {
		setExpireUpdating(true);
		try {
			await room.setExpire(val);
		} finally {
			setExpireUpdating(false);
			setExpireEditing(false);
			setExpireCustomMode(false);
			setExpireCustomInput("60");
		}
	}

	function expireLabel(minutes: number): string {
		if (minutes === 0) return t("chat.expire_never") as string;
		if (minutes < 60) return `${minutes}m`;
		if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
		return `${Math.round(minutes / 1440)}d`;
	}

	// Stores per-message decrypted bodies (keyed by message id).
	// Written by handleBubbleClick on success; persists across polls.
	const [decryptedBodies, setDecryptedBodies] = createSignal(new Map<number, string>());

	// ── Audience editor (owner) — same AclPicker flow as Files permissions ──
	const viewer = useNavViewer();
	const [aclEditing, setAclEditing] = createSignal(false);
	const [aclMode, setAclMode] = createSignal<AclMode>("public");
	const [allowKeys, setAllowKeys] = createSignal(new Set<string>());
	const [denyKeys, setDenyKeys] = createSignal(new Set<string>());
	const [aclSeed, setAclSeed] = createSignal<AclEntry[]>([]);
	const [aclSaving, setAclSaving] = createSignal(false);
	const [aclError, setAclError] = createSignal("");

	function openAclEditor() {
		const acl = room.acl() ?? { allow_cid: [], allow_gid: [], deny_cid: [], deny_gid: [] };
		const mode = aclModeFrom(acl, viewer()?.hash);
		const keys = aclEntryKeys(acl, mode);
		setAclMode(mode);
		setAllowKeys(keys.allow);
		setDenyKeys(keys.deny);
		setAclError("");
		setAclEditing(true);
		// Chips name people, not hashes — resolve the stored contacts.
		void fetchAclNames([...acl.allow_cid, ...acl.deny_cid]).then(setAclSeed);
	}

	function toggleAclEntry(entry: AclEntry, list: "allow" | "deny") {
		const key = entryKey(entry);
		const [mine, setMine, setOther] = list === "allow"
			? [allowKeys, setAllowKeys, setDenyKeys]
			: [denyKeys, setDenyKeys, setAllowKeys];
		const next = new Set(mine());
		next.has(key) ? next.delete(key) : next.add(key);
		setMine(next);
		setOther((prev) => { const n = new Set(prev); n.delete(key); return n; });
	}

	async function saveAcl() {
		const payload = aclPayload(aclMode(), allowKeys(), denyKeys());
		if (aclMode() === "custom" && !payload.allow_cid.length && !payload.allow_gid.length) {
			setAclError(t("chat.private_select_hint") as string);
			return;
		}
		setAclSaving(true);
		setAclError("");
		try {
			await room.setVisibility(payload);
			setAclEditing(false);
		} catch (e) {
			setAclError((e as Error).message);
		} finally {
			setAclSaving(false);
		}
	}

	const privacyBadge = () => (
		<span
			title={isRestricted() ? t("chat.privacy_private") as string : t("chat.privacy_public") as string}
			class={`flex items-center gap-1 shrink-0 text-xs px-1.5 py-0.5 rounded-full border ${
				isRestricted()
					? "border-accent/40 bg-accent/10 text-accent"
					: "border-success/30 bg-success/10 text-success-txt"
			}`}
		>
			<Show when={isRestricted()} fallback={<MdFillLock_open size={11} />}>
				<MdFillLock size={11} />
			</Show>
			{/* In the one-row header (a lead) the lock alone: the row is the name's. */}
			<span class={props.lead ? "sr-only" : "hidden sm:inline"}>
				{isRestricted() ? t("chat.privacy_private") : t("chat.privacy_public")}
			</span>
		</span>
	);

	const presenceCount = createMemo(() => room.presence().length);
	const isRestricted = createMemo(() => {
		const acl = room.acl();
		if (!acl) return null;
		return acl.allow_cid.length > 0 || acl.allow_gid.length > 0 ||
		       acl.deny_cid.length > 0  || acl.deny_gid.length > 0;
	});
	const groupedMessages = createMemo(() => {
		const msgs      = room.messages();
		const decrypted = decryptedBodies();
		// A run is one author's consecutive messages on one day; a new day
		// breaks it and gets a separator.
		const days = msgs.map((m) => chatDate(m.created).toDateString());
		const sameRun = (a: number, b: number) =>
			msgs[a].author_hash === msgs[b].author_hash && days[a] === days[b];
		return msgs.map((msg, i) => ({
			...msg,
			// Use auto-decrypted body when available so the chat renders plaintext
			body: decrypted.get(msg.id) ?? msg.body,
			dayLabel: i === 0 || days[i] !== days[i - 1] ? dayLabel(chatDate(msg.created)) : "",
			isFirst: i === 0 || !sameRun(i - 1, i),
			isLast: i === msgs.length - 1 || !sameRun(i, i + 1),
		}));
	});

	// Who's here: a narrow column beside the messages when the pane is wide
	// enough (toggled by the people button, remembered per device), else the
	// button's dropdown — a fixed column left no room in a docked window or on a phone.
	let paneEl: HTMLDivElement | undefined;
	const [wide, setWide] = createSignal(false);
	onSettled(() => {
		if (!paneEl) return;
		const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= PEOPLE_COLUMN_MIN_PX));
		ro.observe(paneEl);
		return () => ro.disconnect();
	});
	const peopleShown = () => (wide() ? peopleColumn() : presencePop.open());
	function togglePeople() {
		if (wide()) setPeopleColumn(!peopleColumn());
		else presencePop.setOpen(!presencePop.open());
	}
	/** The rows; `hover` contrasts with what they sit on (dropdown: elevated, column: surface). */
	const memberList = (hover: string) => (
		<For each={room.presence()}>
			{(member) => (
				<AuthorPopover
					name={member.name} avatar={member.avatar} url={member.url}
					hash={member.hash} address={member.addr} network={member.network}
				>
				<div class={`flex items-center gap-2 py-1 px-1 -mx-1 rounded-md cursor-pointer ${hover}`}>
					<div class="relative shrink-0">
						<Show
							when={member.avatar}
							fallback={
								<div class="w-6 h-6 rounded-full bg-accent-muted flex items-center justify-center text-[0.625rem] text-accent font-semibold">
									{member.name?.[0]?.toUpperCase() ?? "?"}
								</div>
							}
						>
							<Avatar src={member.avatar} name={member.name} size={6} />
						</Show>
						<span
							class={["absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-surface", {
								"bg-success": member.status === "online",
								"bg-warning": member.status !== "online",
							}]}
						/>
					</div>
					<span class="text-xs text-txt truncate">{member.name}</span>
				</div>
				</AuthorPopover>
			)}
		</For>
	);

	return (
		<div ref={(el) => { paneEl = el; }} class="flex flex-col flex-1 min-h-0">
			{/* Toolbar — the room name: the caller's `lead`, or the window's own header */}
			<div class={["hz-msgr-tools flex items-center gap-2 px-3 py-2 border-b border-rim bg-surface shrink-0 flex-wrap", { "hz-msgr-head": !!props.lead }]}>
				{/* With a lead the group's minimum is its content's (the name's own min width):
				    the icons wrap below rather than overlap it, in every theme. */}
				<div class={["flex items-center gap-2 flex-1", props.lead ? "" : "min-w-0"]}>
					{props.lead}
					<Show when={isRestricted() !== null}>
						{/* The owner edits the audience from the badge; anyone else only
						    sees public/private (core never reveals a room's audience to
						    non-owners). */}
						<Show when={room.isOwner()} fallback={privacyBadge()}>
							<button
								type="button"
								onClick={() => (aclEditing() ? setAclEditing(false) : openAclEditor())}
								aria-expanded={(aclEditing()) ? "true" : "false"}
								class="shrink-0 rounded-full hover:opacity-80 transition-opacity"
							>
								{privacyBadge()}
							</button>
						</Show>
					</Show>
				</div>

				{/* Expiry badge — clickable for owner */}
				<Show when={!room.loading()}>
					<Button
					  variant="ghost"
					  size="sm"
					  disabled={!room.isOwner()}
					  onClick={() => room.isOwner() && setExpireEditing((v) => !v)}
					  title={room.isOwner() ? (t("chat.expire_after") as string) : undefined}
					>
						<MdOutlineTimer class="w-4 h-4" />
						<span class="hidden sm:inline">{expireLabel(room.expire())}</span>
					</Button>
				</Show>

				{/* Own presence status: saved on the hub, applied to every room. */}
				<Show when={isLocalUser()}>
					<IconButton
						label={t(myStatus() === "away" ? "chat.status_away" : "chat.status_online") as string}
						size="sm"
						pressed={myStatus() === "away"}
						onClick={() => void chooseChatStatus(myStatus() === "away" ? "online" : "away").catch((e) => toast.error((e as Error).message))}
					>
						<span class={["block w-2.5 h-2.5 rounded-full", myStatus() === "away" ? "bg-warning" : "bg-success"]} />
					</IconButton>
				</Show>
				{/* Click cycles sound → push → silent */}
				<IconButton
      label={t(`chat.notify_${notifyMode()}`) as string}
      size="sm"
      pressed={notifyMode() !== "silent"}
      onClick={() => void cycleNotify()}
    >
					<Dynamic component={NOTIFY_ICON[notifyMode()]} class="w-4 h-4" />
				</IconButton>
				{/* A remote room is opened from its bookmark, which lives in the bookmarks list. */}
				<Show when={isLocalUser() && !room.remote}>
					{/* In Messenger a phone pins from the room row's ⋯ menu instead. */}
					<IconButton
       label={isBookmarked() ? t("chat.unbookmark") as string : t("chat.bookmark") as string}
       size="sm"
       class={props.lead ? "max-sm:hidden" : undefined}
       pressed={isBookmarked()}
       onClick={() => void toggleBookmark()}
     >
						<Show when={isBookmarked()} fallback={<MdOutlineBookmark_border class="w-4 h-4" />}><MdFillBookmark class="w-4 h-4" /></Show>
					</IconButton>
				</Show>
				{/* A visitor from another hub saves the bookmark on their own hub. */}
				<Show when={!isLocalUser() && room.bookmarkUrl()}>
					<a
						href={room.bookmarkUrl()!}
						target="_blank"
						rel="noopener"
						title={t("chat.bookmark_on_home") as string}
						aria-label={t("chat.bookmark_on_home") as string}
						class="p-1.5 rounded-lg transition-colors hover:bg-elevated text-muted hover:text-txt"
					>
						<MdOutlineBookmark_border class="w-4 h-4" />
					</a>
				</Show>
				{/* Esc/backdrop only minimize (still joined); this closes the window,
				    and the session's cleanup leaves the room. */}
				{/* In Messenger a phone has Leave in the bottom bar's page actions. */}
				<IconButton label={t("chat.leave") as string} size="sm" class={props.lead ? "max-sm:hidden" : undefined} onClick={props.onClose}>
					<MdOutlineLogout class="w-4 h-4" />
				</IconButton>
				{/* Who's here — the column's toggle when wide, else a dropdown (see peopleShown). */}
				<div ref={presencePop.ref}>
					<Button
					  variant="ghost"
					  size="sm"
					  class="tabular-nums"
					  onClick={togglePeople}
					  pressed={wide() && peopleColumn()}
					  aria-haspopup={wide() ? undefined : "true"}
					  aria-expanded={peopleShown() ? "true" : "false"}
					  title={`${presenceCount()} ${t("chat.online_count")}`}
					>
						<MdFillPeople class="w-4 h-4" />
						{presenceCount()}
					</Button>
				</div>
				<Show when={!wide() && presencePop.open()}>
					<Portal mount={topLayer()}>
						<div
							ref={presencePop.floating}
							style={presencePop.style()}
							class="z-[60] w-56 max-w-[calc(100vw-1rem)] rounded-lg border border-rim bg-elevated shadow-lg"
						>
							<p class="text-xs font-medium text-muted px-3 py-2 border-b border-rim">
								{presenceCount()} {t("chat.online_count")}
							</p>
							<div class="max-h-72 overflow-y-auto px-2 py-2 space-y-1">
								{memberList("hover:bg-surface")}
							</div>
						</div>
					</Portal>
				</Show>
			</div>

			{/* Audience editor — owner only */}
			<Show when={aclEditing()}>
				<div class="px-3 py-2 border-b border-rim bg-surface space-y-2 shrink-0">
					<AclPicker
						mode={aclMode()}
						onModeChange={setAclMode}
						allowEntries={allowKeys()}
						denyEntries={denyKeys()}
						seedEntries={aclSeed()}
						onToggle={toggleAclEntry}
						onClear={() => { setAllowKeys(new Set<string>()); setDenyKeys(new Set<string>()); }}
					/>
					<p class="text-[0.6875rem] text-muted">
						{aclMode() === "public" && t("chat.visibility_public")}
						{aclMode() === "connections" && t("chat.visibility_connections")}
						{aclMode() === "me" && t("chat.visibility_me")}
						{aclMode() === "custom" && t("chat.visibility_private")}
					</p>
					<Show when={aclError()}>
						<p class="text-xs text-danger-txt">{aclError()}</p>
					</Show>
					<div class="flex justify-end gap-2">
						<Button variant="ghost" size="sm" onClick={() => setAclEditing(false)}>
							{t("chat.cancel")}
						</Button>
						<Button size="sm" onClick={() => void saveAcl()} disabled={aclSaving()}>
							{t("chat.save")}
						</Button>
					</div>
				</div>
			</Show>

			{/* Expiry picker — owner only */}
			<Show when={expireEditing()}>
				<div class="px-4 py-2 border-b border-rim bg-surface flex items-center gap-3 flex-wrap">
					<span class="text-xs text-muted shrink-0">{t("chat.expire_after")}</span>
					<div class="flex gap-1.5 flex-wrap items-center">
						{([
							[0,     "Never"],
							[5,     "5m"],
							[60,    "1h"],
							[1440,  "24h"],
							[10080, "1w"],
						] as [number, string][]).map(([val, label]) => (
							<Button
							  variant="ghost"
							  size="sm"
							  pressed={room.expire() === val && !expireCustomMode()}
							  onClick={() => { void handleSetExpire(val); setExpireCustomMode(false); }}
							  disabled={expireUpdating()}
							>
								{label}
							</Button>
						))}
						<Button
						  variant="ghost"
						  size="sm"
						  pressed={expireCustomMode()}
						  onClick={() => { setExpireCustomMode(true); }}
						  disabled={expireUpdating()}
						>
							Custom
						</Button>
						<Show when={expireCustomMode()}>
							<Input
							  size="sm"
							  class="w-16"
							  type="number"
							  min="1"
							  max="10080"
							  value={expireCustomInput()}
							  onInput={(e) => setExpireCustomInput(e.currentTarget.value)}
							  placeholder="min"
							/>
							<Button
							  size="sm"
							  onClick={() => void handleSetExpire(parseInt(expireCustomInput()) || 0)}
							  disabled={expireUpdating()}
							>
								Set
							</Button>
						</Show>
					</div>
					<button
						onClick={() => setExpireEditing(false)}
						class="ml-auto text-xs text-muted hover:text-txt transition-colors"
					>
						{t("chat.cancel")}
					</button>
				</div>
			</Show>

			<div class="flex flex-1 min-h-0">
				{/* Messages area */}
				<div class="flex flex-col flex-1 min-w-0">
					{/* Loading skeleton */}
					<Show when={room.loading()}>
						<div class="flex-1 p-4 space-y-3">
							<For each={[0, 1, 2, 3]}>
								{(_, i) => (
									<div
										class={["flex gap-2 animate-pulse", { "flex-row-reverse": i() % 3 === 0 }]}
									>
										<div class="w-7 h-7 rounded-full bg-elevated shrink-0" />
										<div class="space-y-1 flex-1 max-w-xs">
											<div class="h-3 bg-elevated rounded w-20" />
											<div class="h-8 bg-elevated rounded-xl" />
										</div>
									</div>
								)}
							</For>
						</div>
					</Show>

					{/* A room on another hub that can't be opened from here */}
					<Show when={room.failed() && room.remote}>
						{(r) => (
							<div class="flex-1 flex items-center justify-center p-4">
								<div class="text-center space-y-3 max-w-xs">
									<p class="text-sm text-muted">{t("chat.remote_unavailable")}</p>
									<a class={buttonClass("primary", "sm")} href={r().visitUrl} target="_blank" rel="noopener">
										{t("chat.remote_open_there")}
									</a>
								</div>
							</div>
						)}
					</Show>

					{/* Empty */}
					<Show when={!room.loading() && !room.failed() && room.messages().length === 0}>
						<div class="flex-1 flex items-center justify-center">
							<div class="text-center space-y-2">
								<MdFillChat class="text-3xl text-muted mx-auto" />
								<p class="text-sm text-muted">{t("chat.no_messages")}</p>
							</div>
						</div>
					</Show>

					{/* Message list */}
					<Show when={!room.loading() && room.messages().length > 0}>
						<div
							ref={messagesEl}
							onScroll={onScroll}
							class="hz-wire flex-1 overflow-y-auto px-4 py-3 space-y-0.5 scroll-smooth"
						>
							<LoadMore
								hasMore={room.hasEarlier()}
								loading={room.loadingEarlier()}
								onClick={() => void loadEarlier()}
								label={t("chat.load_earlier") as string}
							/>
							<For each={groupedMessages()}>
								{(msg) => {
									// Rough self-detection by name match
									const isSelf = () =>
										!!room.viewerHash() && msg.author_hash === room.viewerHash();

									return (
										<>
										<Show when={msg.dayLabel}>
											<div class="hz-wire-day flex items-center gap-3 pt-4 pb-1" role="separator">
												<div class="flex-1 h-px bg-rim" />
												<span class="text-[0.6875rem] font-medium text-muted">{msg.dayLabel}</span>
												<div class="flex-1 h-px bg-rim" />
											</div>
										</Show>
										<div
											class={["hz-wire-row flex gap-2 py-px", {
												"justify-end": isSelf(),
												"mt-2.5": msg.isFirst,
											}]}
										>
											{/* Avatar — others only, first of a run; your own messages
											    need no face or name. */}
											<Show when={!isSelf() && msg.isFirst}>
												<AuthorPopover
													name={msg.author_name} avatar={msg.author_avatar} url={msg.author_url}
													hash={msg.author_hash} address={msg.author_addr} network={msg.author_network}
												>
												<div class="w-7 h-7 shrink-0 mt-0.5 cursor-pointer">
													<Show
														when={msg.author_avatar}
														fallback={
															<div class="w-7 h-7 rounded-full bg-accent-muted flex items-center justify-center text-xs text-accent font-semibold">
																{msg.author_name?.[0]?.toUpperCase() ?? "?"}
															</div>
														}
													>
														<Avatar src={msg.author_avatar} name={msg.author_name} size={7} />
													</Show>
												</div>
												</AuthorPopover>
											</Show>
											<Show when={!isSelf() && !msg.isFirst}>
												<div class="w-7 shrink-0" />
											</Show>

											{/* Bubble */}
											<div
												class={["max-w-[80%] min-w-0 space-y-0.5", { "items-end flex flex-col": isSelf() }]}
											>
												<Show when={!isSelf() && msg.isFirst}>
													<p class="hz-wire-from text-[0.6875rem] font-medium text-muted px-1">
														<AuthorPopover
															inline name={msg.author_name} avatar={msg.author_avatar} url={msg.author_url}
															hash={msg.author_hash} address={msg.author_addr} network={msg.author_network}
														>
															<span class="cursor-pointer hover:text-txt hover:underline">{msg.author_name}</span>
														</AuthorPopover>
													</p>
												</Show>
												<div
													data-self={isSelf() ? "" : undefined}
													class={["hz-wire-slip px-3 py-1.5 text-sm leading-relaxed rounded-2xl break-words max-w-full", {
														"bg-accent text-accent-fg rounded-tr-sm": isSelf(),
														"bg-elevated text-txt rounded-tl-sm": !isSelf(),
														"rounded-tr-2xl": isSelf() && !msg.isFirst,
														"rounded-tl-2xl": !isSelf() && !msg.isFirst,
													}]}
													title={chatDate(msg.created).toLocaleString(locale())}
													data-msg-id={String(msg.id)}
													onClick={handleBubbleClick}
												>
													<div class="post-body" innerHTML={sanitizeHtml(bbcodeDisplay(msg.body))} />
												</div>
												<Show when={msg.isLast}>
													<p class="hz-wire-meta text-[0.625rem] text-muted px-1 tabular-nums">
														{chatDate(msg.created).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" })}
													</p>
												</Show>
											</div>
										</div>
										</>
									);
								}}
							</For>
						</div>
					</Show>

					<Show when={room.typing().length}>
						<p class="px-4 pb-1 text-xs text-muted" aria-live="polite">
							{t("chat.typing", { names: room.typing().join(", ") })}
						</p>
					</Show>
					<Show when={!room.failed()}>
					<ChatComposer
						send={(body, mimetype) => { pinned = true; return room.send(body, mimetype); }}
						onTyping={() => room.typed()}
						scope={`chat:${room.nick}:${room.roomId}`}
						encrypt
						// Into the viewer's own cloud, in a folder for the room, under the room's ACL.
						// Not for a restricted room on another hub: its ACL names that hub's
						// privacy groups, which mean nothing here, so the file would go out public.
						upload={room.remote && isRestricted() !== false ? undefined : async (file, onPct) => {
							if (!currentNick() || !room.name()) throw new Error("room not loaded");
							return (await uploadChatMedia(currentNick(), room.name(), file, onPct, room.acl())).bbcode;
						}}
					/>
					</Show>
				</div>

				<Show when={wide() && peopleColumn() && !room.failed()}>
					<aside class="w-48 shrink-0 flex flex-col min-h-0 border-l border-rim bg-surface" aria-label={t("chat.people") as string}>
						<p class="text-xs font-medium text-muted px-3 py-2 border-b border-rim shrink-0">
							{presenceCount()} {t("chat.online_count")}
						</p>
						<div class="flex-1 overflow-y-auto px-2 py-2 space-y-1">
							{memberList("hover:bg-elevated")}
						</div>
					</aside>
				</Show>
			</div>
		</div>
	);
}
