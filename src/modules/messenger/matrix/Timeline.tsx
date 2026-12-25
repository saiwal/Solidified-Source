// One Matrix room: messages (newest at the bottom), older-page loading, a
// plain-text composer, read receipts, and accept/decline for an invite.
import DOMPurify from "dompurify";
import { For, Show, createMemo, createSignal, lazy, onCleanup, untrack, useContext, createEffect } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { ComposerFrameContext, openMatrix } from "@/shared/views/modal-host";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import { Button, IconButton } from "@ui/Button";
import { ProgressBar } from "@ui/ProgressBar";
import { Textarea } from "@ui/Field";
import { Spinner } from "@ui/Spinner";
import { MdOutlineAdd_reaction, MdOutlineArrow_back, MdOutlineAttach_file, MdOutlineClose, MdOutlineDownload, MdOutlineFolder, MdOutlineImage, MdOutlineLock, MdOutlineMore_horiz, MdOutlineNotifications, MdOutlineNotifications_off, MdOutlinePhoto_camera, MdOutlinePicture_in_picture_alt, MdOutlineReply, MdOutlineSend } from "solid-icons/md";
import { Menu, MenuItem } from "@ui/Menu";
import { Popover } from "@ui/Popover";
import { emojiChar, type EmojiEntry } from "@utsukta/spa-core/store/emoji-store";
import { fullImage, lightboxRef } from "@utsukta/spa-core/lib/useLightbox";
import { currentNick } from "@utsukta/spa-core/store/auth-store";
import type { HubFile } from "@utsukta/spa-core/store/share";
import EmojiPicker, { EmojiPanel } from "@/shared/editor/emoji/EmojiPicker";
import EmojiPopup from "@/shared/editor/emoji/EmojiPopup";
import { useEmoji } from "@/shared/editor/emoji/useEmoji";
import { shareTargetForFile, shareTargetForPhoto } from "@/shared/lib/shareLinks";
import { isMuted, setMuted } from "./alerts";
import { client, sdk, tick } from "./client";
import { EMOJI_SIZE, MatrixAttachment, MxcEmoji, attachmentName, attachmentUrl, download, type Content } from "./MatrixMedia";
import { enqueue, mediaUrl, sendAttachment, transfer } from "./media";
import { SAVE_FOLDER, readHubFile, saveToFiles } from "./hub-files";
import { isAttachment, isMessage, plainBody, replyTarget, safeName, splitLinks, summary } from "./text";
import { POST_PROSE } from "@/shared/lib/prose";

const CameraCapture = lazy(() => import("@/shared/editor/attachments/CameraCapture"));
const FilePickerModal = lazy(() => import("@/shared/editor/attachments/picker/FilePickerModal"));

// The HTML subset the Matrix spec allows in formatted_body.
const ALLOWED_TAGS = ["font", "del", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "p", "a", "ul", "ol",
  "sup", "sub", "li", "b", "i", "u", "strong", "em", "s", "strike", "code", "hr", "br", "div", "table",
  "thead", "tbody", "tr", "th", "td", "caption", "pre", "span", "details", "summary", "img"];
// No colour attributes: a sender-picked colour can vanish on some of the 23 theme presets.
const PLAIN_ATTR = ["start", "colspan", "rowspan", "alt", "title", "data-mx-emoticon"];

// Own instance, so the app's other DOMPurify calls keep their settings.
const purify = DOMPurify(window);

const newTab = (a: HTMLAnchorElement) => {
  a.target = "_blank";
  a.rel = "noopener noreferrer nofollow";
  return a;
};
/** Text with its web addresses as links. */
const linked = (body: string): (string | Node)[] => splitLinks(body).map(({ text, href }) =>
  (href ? newTab(Object.assign(document.createElement("a"), { href, textContent: text })) : text));

/**
 * formatted_body is federated HTML: allowlisted, links forced to a new tab,
 * bare addresses made links. Worked on as DOM nodes throughout — rewriting the
 * serialized string would let an "<a " inside an attribute value break out.
 */
export function renderMatrixHtml(html: string): DocumentFragment {
  const body = purify.sanitize(html.replace(/<mx-reply>[\s\S]*?<\/mx-reply>/g, ""), {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ["href", "src", ...PLAIN_ATTR],
    // Without this the URI rule below applies to them too, and drops them.
    ADD_URI_SAFE_ATTR: PLAIN_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?|mailto|mxc):/i,
    RETURN_DOM_FRAGMENT: true,
  }) ?? document.createDocumentFragment();

  const texts: Text[] = [];
  const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) texts.push(walk.currentNode as Text);
  for (const node of texts) {
    if (!node.parentElement?.closest("a, code, pre")) node.replaceWith(...linked(node.data));
  }
  for (const a of body.querySelectorAll("a")) {
    if (a.protocol === "mxc:") a.removeAttribute("href"); // the rule above lets it in for images
    newTab(a);
  }

  // Images only from the homeserver, and only through mediaUrl(): one from the
  // web would tell its server who reads the message, and when.
  for (const img of body.querySelectorAll("img")) {
    const mxc = img.getAttribute("src") ?? "";
    img.removeAttribute("src"); // shows the alt text until the image is there
    if (!mxc.startsWith("mxc://")) { img.replaceWith(img.alt); continue; }
    const emoticon = img.hasAttribute("data-mx-emoticon");
    img.className = emoticon ? "emoji" : "max-h-60";
    fullImage.set(img, () => mediaUrl({ url: mxc }, undefined));
    mediaUrl({ url: mxc }, undefined, emoticon ? EMOJI_SIZE : { w: 800, h: 600 }).then((u) => { img.src = u; }, () => {});
  }
  return body;
}

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🎉", "👀", "🙏", "🔥", "✅", "👎", "🤔"];
/** Apps disagree on whether 👍 carries the "show as emoji" mark (U+FE0F). Same reaction either way. */
const sameKey = (key: string) => key.replace(/\uFE0F/g, "");
type Reaction = { key: string; list: sdk.MatrixEvent[] };
/** The name another app gave its custom emoji, e.g. ":blobcat:". */
const shortcode = (r: Reaction) => {
  const c = r.list[0].getContent() as Record<string, unknown>;
  return String(c.shortcode ?? c["com.beeper.reaction.shortcode"] ?? "emoji");
};

/** Quick reactions, with the hub's whole picker one click further. */
function ReactionPicker(props: { onPick: (key: string) => void }) {
  const { t } = useI18n();
  const [all, setAll] = createSignal(false);
  let panel: HTMLDivElement | undefined;
  // The clicked button is gone: put the keyboard in the search field (on a
  // touch screen that would only bring up the on-screen one, over the emoji).
  createEffect(all, (open) => {
    if (open && matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => panel?.querySelector("input")?.focus());
  });
  return (
    <Show
      when={all()}
      fallback={
        <div class="grid grid-cols-7 gap-0.5">
          <For each={QUICK_REACTIONS}>
            {(key) => (
              <button type="button" class="w-8 h-8 rounded-lg text-lg hover:bg-elevated" aria-label={key} onClick={() => props.onPick(key)}>{key}</button>
            )}
          </For>
          <IconButton label={t("matrix.more_emoji") as string} size="sm" class="w-8! h-8!" onClick={() => setAll(true)}>
            <MdOutlineMore_horiz size={18} />
          </IconButton>
        </div>
      }
    >
      <div ref={panel} class="w-[22rem] max-w-[calc(100vw-2rem)]">
        <EmojiPanel unicode onSelect={(entry) => props.onPick(emojiChar(entry)!)} />
      </div>
    </Show>
  );
}

/** What you typed but didn't send, per room, until a reload: the room closes when
 *  you pick another one, or when another tab takes Matrix over. */
const drafts = new Map<string, string>();

/** `back` is the list url in Messenger; absent when hosted in a MatrixWindow. */
export default function Timeline(props: { roomId: string; back?: string }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const frame = useContext(ComposerFrameContext);
  const inWindow = !!frame;
  const room = createMemo(() => { tick(); return client()?.getRoom(props.roomId) ?? null; });
  const me = () => client()?.getUserId() ?? "";
  // Newest first: the column is flex-col-reverse, so the view stays pinned
  // to the bottom as messages arrive, with no scroll bookkeeping.
  const events = createMemo(() => {
    tick();
    return [...(room()?.getLiveTimeline().getEvents() ?? [])].filter(isMessage).reverse();
  });
  const membership = () => { tick(); return room()?.getMyMembership(); };
  const encrypted = () => { tick(); return !!room()?.hasEncryptionStateEvent(); };
  const canLoadMore = () => { tick(); return room()?.getLiveTimeline().getPaginationToken(sdk.EventTimeline.BACKWARDS) != null; };

  const [loadingMore, setLoadingMore] = createSignal(false);
  async function loadMore() {
    const c = client(), r = room();
    if (!c || !r) return;
    setLoadingMore(true);
    try { await c.scrollback(r, 30); } finally { setLoadingMore(false); }
  }

  // Read receipt for the newest message from someone else, once per event, and
  // only once it's on screen: not from a background tab or a minimized window.
  const [tabVisible, setTabVisible] = createSignal(document.visibilityState === "visible");
  const onVisibility = () => setTabVisible(document.visibilityState === "visible");
  document.addEventListener("visibilitychange", onVisibility);
  onCleanup(() => document.removeEventListener("visibilitychange", onVisibility));
  const onScreen = () => tabVisible() && frame?.mode() !== "min";
  let receipted = "";
  createEffect(() => {
    const last = events().find((e) => e.getSender() !== me());
    return { c: client(), last, seen: onScreen() && membership() === sdk.KnownMembership.Join };
  }, ({ c, last, seen }) => {
    const id = last?.getId();
    if (!last || !id || id === receipted || !seen) return;
    receipted = id;
    void c?.sendReadReceipt(last).catch(() => {});
  });

  // Attachments: from this device (button, paste, drop, camera), or a copy of a
  // hub file — a private one can't be opened from Matrix.
  const sendFailed = (e: Error) => toast.error(t("matrix.send_failed", { error: e.message }) as string);
  function sendFiles(files: File[]) {
    const roomId = props.roomId;
    for (const f of files) enqueue(roomId, t("matrix.uploading", { name: f.name }) as string, (onProgress) => sendAttachment(roomId, f, onProgress), sendFailed);
  }
  function sendHubFiles(files: (HubFile | undefined)[]) {
    const roomId = props.roomId;
    for (const f of files) {
      if (f) enqueue(roomId, t("matrix.uploading", { name: f.name }) as string, async (onProgress) => sendAttachment(roomId, await readHubFile(f), onProgress), sendFailed);
    }
  }
  function saveAttachment(c: Content) {
    const name = safeName(attachmentName(c), c.info?.mimetype);
    const folder = `/cloud/${currentNick()}/${SAVE_FOLDER}`;
    enqueue(props.roomId, t("matrix.saving", { name }) as string, async (onProgress) => {
      const file = await (await fetch(await attachmentUrl(c))).blob();
      const saved = await saveToFiles(file, name, onProgress, {
        shared: t("matrix.save_shared", { folder: SAVE_FOLDER }) as string,
        refused: t("matrix.save_refused") as string,
      });
      toast.success(t("matrix.saved", { name: saved }) as string, undefined, () => navigate(folder));
    }, (e) => toast.error(t("matrix.save_failed", { error: e.message }) as string));
  }
  const upload = () => { const u = transfer(); return u?.roomId === props.roomId ? u : null; };
  const [picking, setPicking] = createSignal<"hub" | "camera" | null>(null);
  let fileInput: HTMLInputElement | undefined;

  const [draft, setDraft] = createSignal(untrack(() => drafts.get(props.roomId) ?? ""));
  createEffect(() => [props.roomId, draft()] as const, ([id, text]) => { drafts.set(id, text); });
  const [sending, setSending] = createSignal(false);
  const [replyTo, setReplyTo] = createSignal<sdk.MatrixEvent | null>(null);
  let textarea: HTMLTextAreaElement | undefined;
  const emoji = useEmoji({ unicode: true });
  const suggest = (entry: EmojiEntry) => emoji.insertTextarea(entry, textarea!, setDraft);
  function insertEmoji(entry: EmojiEntry) {
    const el = textarea!;
    el.setRangeText(emojiChar(entry)!, el.selectionStart, el.selectionEnd, "end");
    setDraft(el.value);
    el.focus();
  }
  const startReply = (ev: sdk.MatrixEvent) => { setReplyTo(ev); textarea?.focus(); };
  async function send() {
    const body = draft().trim();
    const c = client();
    if (!body || !c) return;
    setSending(true);
    try {
      const target = replyTo()?.getId();
      await c.sendMessage(props.roomId, {
        msgtype: "m.text",
        body,
        ...(target ? { "m.relates_to": { "m.in_reply_to": { event_id: target } } } : {}),
      } as never);
      setDraft("");
      setReplyTo(null);
    } catch (e) {
      sendFailed(e as Error);
    } finally {
      setSending(false);
    }
  }

  const muted = createMemo(() => { tick(); const c = client(); return !!c && isMuted(c, props.roomId); });
  const toggleMute = () => void setMuted(client()!, props.roomId, !muted()).catch((e) => toast.error((e as Error).message));

  const [busy, setBusy] = createSignal(false);
  async function answerInvite(accept: boolean) {
    const c = client();
    if (!c) return;
    setBusy(true);
    try { await (accept ? c.joinRoom(props.roomId) : c.leave(props.roomId)); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  const senderName = (ev: sdk.MatrixEvent) => room()?.getMember(ev.getSender() ?? "")?.name ?? ev.getSender() ?? "";
  const time = (ev: sdk.MatrixEvent) =>
    new Date(ev.getTs()).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  /** The day to announce above the i-th newest message: set where a new one begins. */
  const dayAbove = (i: number) => {
    const at = new Date(events()[i]?.getTs() ?? 0), older = events()[i + 1];
    if (older && new Date(older.getTs()).toDateString() === at.toDateString()) return "";
    const year = at.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
    return at.toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", year });
  };

  // ── reactions ──
  /** The live reactions to a message, most used first. */
  const reactionsFor = (ev: sdk.MatrixEvent): Reaction[] => {
    tick();
    const id = ev.getId();
    const byKey = id ? room()?.relations.getChildEventsForEvent(id, "m.annotation", "m.reaction")?.getSortedAnnotationsByKey() : null;
    const groups = new Map<string, Reaction>();
    for (const [key, set] of byKey ?? []) {
      const list = [...set].filter((e) => !e.isRedacted());
      if (!list.length) continue;
      const same = groups.get(sameKey(key));
      if (same) same.list.push(...list);
      else groups.set(sameKey(key), { key, list });
    }
    return [...groups.values()].sort((a, b) => b.list.length - a.list.length);
  };
  async function toggleReaction(ev: sdk.MatrixEvent, key: string) {
    const c = client(), id = ev.getId();
    if (!c || !id) return;
    // Join the reaction that's there, in its own spelling.
    const there = reactionsFor(ev).find((r) => sameKey(r.key) === sameKey(key));
    const mine = there?.list.filter((e) => e.getSender() === me()) ?? [];
    try {
      if (mine.length) await Promise.all(mine.map((e) => c.redactEvent(props.roomId, e.getId()!)));
      else await c.sendEvent(props.roomId, "m.reaction" as never, { "m.relates_to": { rel_type: "m.annotation", event_id: id, key: there?.key ?? key } } as never);
    } catch (e) {
      sendFailed(e as Error);
    }
  }

  /** A short plain-text line for quoting a message. */
  const snippet = (ev: sdk.MatrixEvent) => {
    tick();
    return ev.isDecryptionFailure() ? t("matrix.undecryptable") as string : summary(ev);
  };
  const jumpTo = (id: string) =>
    document.querySelector(`[data-event-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });

  function ReplyQuote(p: { id: string }) {
    const target = () => { tick(); return room()?.findEventById(p.id); };
    return (
      <button type="button" onClick={() => jumpTo(p.id)}
        class="block w-full text-left mb-1 pl-2 border-l-2 border-accent text-xs text-muted hover:text-txt">
        <Show when={target()} fallback={t("matrix.reply_unknown")}>
          <span class="font-medium text-txt">{senderName(target()!)}</span>
          <span class="block truncate">{snippet(target()!)}</span>
        </Show>
      </button>
    );
  }

  function Body(p: { ev: sdk.MatrixEvent }) {
    // tick(): decryption swaps an event's type and content in place, same
    // object. Memos, so a body is rebuilt only when its own event changed, not
    // (a playing video, say) whenever anyone writes anything.
    const failed = createMemo(() => { tick(); return p.ev.isDecryptionFailure(); });
    const evType = createMemo(() => { tick(); return p.ev.getType(); });
    const content = createMemo(() => { tick(); return p.ev.getContent(); });
    return (
      <Show
        when={!failed()}
        fallback={<span class="italic text-muted">{t("matrix.undecryptable")}</span>}
      >
        <Show when={evType() !== "m.room.encrypted"} fallback={<span class="text-muted">…</span>}>
          {(() => {
            const c = content();
            const type = String(c.msgtype ?? "");
            if (isAttachment(evType(), type)) return <MatrixAttachment type={evType()} content={c} />;
            const prefix = type === "m.emote" ? `* ${senderName(p.ev)} ` : "";
            const html = c.format === "org.matrix.custom.html" && typeof c.formatted_body === "string";
            const parts = html ? [renderMatrixHtml(c.formatted_body)] : linked(plainBody(p.ev));
            return (
              <div
                ref={(el) => el.append(prefix, ...parts)}
                class={html
                  ? `${POST_PROSE} text-txt prose-p:my-0 prose-headings:my-1 prose-blockquote:my-1 prose-pre:my-1 prose-ul:my-0 prose-ol:my-0 [&_table]:block [&_table]:overflow-x-auto`
                  : "whitespace-pre-wrap break-words [&_a]:text-accent-txt [&_a]:hover:underline"}
              />
            );
          })()}
        </Show>
      </Show>
    );
  }

  return (
    <div class="flex-1 flex flex-col min-h-0" data-matrix-room={props.roomId}>
      <header class="flex items-center gap-2 px-3 py-2 border-b border-rim shrink-0">
        <Show when={props.back}>
          <a href={props.back!} class="md:hidden p-1 text-muted hover:text-txt" aria-label={t("matrix.back") as string}>
            <MdOutlineArrow_back size={20} />
          </a>
        </Show>
        {/* A window's own header already names the room. */}
        <h2 class="flex-1 min-w-0 text-sm font-semibold text-txt truncate">{inWindow ? "" : room()?.name ?? props.roomId}</h2>
        <Show when={encrypted()}>
          <MdOutlineLock size={16} class="text-muted shrink-0" aria-label={t("matrix.encrypted") as string} />
        </Show>
        <Show when={membership() === sdk.KnownMembership.Join}>
          <IconButton label={t(muted() ? "matrix.unmute" : "matrix.mute") as string} size="sm" onClick={toggleMute}>
            <Show when={muted()} fallback={<MdOutlineNotifications size={18} />}><MdOutlineNotifications_off size={18} /></Show>
          </IconButton>
        </Show>
        <Show when={!inWindow}>
          <IconButton label={t("matrix.pop_out") as string} size="sm"
            onClick={() => { openMatrix(props.roomId, room()?.name ?? ""); if (props.back) navigate(props.back); }}>
            <MdOutlinePicture_in_picture_alt size={18} />
          </IconButton>
        </Show>
      </header>

      <Show when={room()} fallback={<div class="flex-1 flex items-center justify-center"><Spinner /></div>}>
        <Show
          when={membership() !== sdk.KnownMembership.Invite}
          fallback={
            <div class="flex-1 flex flex-col items-center justify-center gap-3 p-4 text-center">
              <p class="text-sm text-txt">{room()!.name}</p>
              <div class="flex flex-wrap gap-2 justify-center">
                <Button onClick={() => void answerInvite(true)} disabled={busy()}>{t("matrix.accept")}</Button>
                <Button variant="ghost" onClick={() => void answerInvite(false)} disabled={busy()}>{t("matrix.decline")}</Button>
              </div>
            </div>
          }
        >
          <div
            ref={lightboxRef()}
            class="flex-1 min-h-0 overflow-y-auto flex flex-col-reverse gap-1 px-3 py-2"
            onDragOver={(e) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); }}
            onDrop={(e) => { const fs = [...(e.dataTransfer?.files ?? [])]; if (fs.length) { e.preventDefault(); sendFiles(fs); } }}
          >
            <For each={events()}>
              {(ev, i) => {
                const mine = untrack(() => ev.getSender() === me()); // never changes for a message
                const quoted = replyTarget(ev);
                const day = createMemo(() => dayAbove(i()));
                const reactions = createMemo(() => reactionsFor(ev));
                const attachment = createMemo(() => { tick(); return isAttachment(ev.getType(), ev.getContent().msgtype) ? ev.getContent() as Content : null; });
                return (<>
                  <div data-event-id={(tick(), ev.getId())} class={["hz-item group flex flex-col max-w-[85%]", { "self-end items-end": mine, "self-start": !mine }]}>
                    <Show when={!mine}>
                      <span class="text-[0.6875rem] text-muted px-1">{senderName(ev)}</span>
                    </Show>
                    <div class={["flex items-center gap-1 max-w-full", { "flex-row-reverse justify-end": !mine }]}>
                      {/* Actions: hover/focus on desktop, always visible on touch widths. */}
                      <div class="flex items-center gap-0.5 shrink-0 opacity-100 md:pointer-fine:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                        <Popover
                          placement="top"
                          role="dialog"
                          label={t("matrix.react") as string}
                          class="p-1.5"
                          trigger={(tp) => (
                            <IconButton {...tp} label={t("matrix.react") as string} size="sm" data-key="messenger.react"><MdOutlineAdd_reaction size={16} /></IconButton>
                          )}
                        >
                          {(close) => <ReactionPicker onPick={(key) => { close(); void toggleReaction(ev, key); }} />}
                        </Popover>
                        <IconButton label={t("matrix.reply") as string} size="sm" data-key="messenger.reply" onClick={() => startReply(ev)}>
                          <MdOutlineReply size={16} />
                        </IconButton>
                        <Show when={attachment()}>
                          <Menu
                            label={attachmentName(attachment()!)}
                            class="w-60 max-w-[calc(100vw-1rem)]"
                            trigger={(mp) => <IconButton {...mp} label={t("layout.more") as string} size="sm"><MdOutlineMore_horiz size={16} /></IconButton>}
                          >
                            <MenuItem icon={<MdOutlineDownload size={16} />} onClick={() => void download(attachment()!)}>{t("matrix.save_to_device")}</MenuItem>
                            <MenuItem icon={<MdOutlineFolder size={16} />} onClick={() => saveAttachment(attachment()!)}>{t("matrix.save_to_files")}</MenuItem>
                          </Menu>
                        </Show>
                      </div>
                      <div class={["min-w-0 rounded-2xl px-3 py-1.5 text-sm", { "bg-accent-muted text-txt": mine, "bg-elevated text-txt": !mine }]}>
                        <Show when={quoted}><ReplyQuote id={quoted!} /></Show>
                        <Body ev={ev} />
                      </div>
                    </div>
                    <Show when={reactions().length}>
                      <div class={["flex flex-wrap gap-1 mt-0.5 px-1", { "justify-end": mine }]}>
                        <For each={reactions()} keyed={(r) => sameKey(r.key)}>
                          {(r) => {
                            const reacted = () => r().list.some((e) => e.getSender() === me());
                            return (
                              <button type="button" aria-pressed={(reacted()) ? "true" : "false"} onClick={() => void toggleReaction(ev, r().key)}
                                title={r().list.map(senderName).join(", ")}
                                class={["inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-xs tabular-nums transition-colors", { "border-accent bg-accent-muted text-txt": reacted(), "border-rim bg-surface text-muted hover:border-accent": !reacted() }]}>
                                <Show when={r().key.startsWith("mxc://")} fallback={<span class="max-w-24 truncate">{r().key}</span>}>
                                  <MxcEmoji mxc={r().key} alt={shortcode(r())} />
                                </Show>
                                {r().list.length}
                              </button>
                            );
                          }}
                        </For>
                      </div>
                    </Show>
                    <span class="text-[0.625rem] text-muted px-1 tabular-nums" title={new Date(ev.getTs()).toLocaleString(locale())}>{time(ev)}</span>
                  </div>
                  {/* After the message, so above it: the column is reversed. */}
                  <Show when={day()}>
                    <div class="hz-wire-day flex items-center gap-3 pt-4 pb-1" role="separator">
                      <div class="flex-1 h-px bg-rim" />
                      <span class="text-[0.6875rem] font-medium text-muted uppercase">{day()}</span>
                      <div class="flex-1 h-px bg-rim" />
                    </div>
                  </Show>
                </>);
              }}
            </For>
            <Show when={canLoadMore()}>
              <button
                type="button"
                class="self-center py-2 text-xs text-muted hover:text-txt disabled:opacity-50"
                disabled={loadingMore()}
                onClick={() => void loadMore()}
              >
                {t("matrix.load_more")}
              </button>
            </Show>
          </div>

          <Show when={upload()}>
            <div class="flex items-center gap-2 px-3 pt-2 text-xs text-muted shrink-0">
              <Spinner size="sm" />
              <span class="flex-1 min-w-0 truncate">{upload()!.label}</span>
              <ProgressBar value={upload()!.fraction * 100} label={upload()!.label} class="w-24!" />
            </div>
          </Show>
          <Show when={replyTo()}>
            <div class="flex items-center gap-2 px-3 pt-2 text-xs shrink-0 border-t border-rim">
              <MdOutlineReply size={14} class="text-muted shrink-0" />
              <span class="flex-1 min-w-0 truncate text-muted">
                {t("matrix.replying_to", { name: senderName(replyTo()!) })}: <span class="text-txt">{snippet(replyTo()!)}</span>
              </span>
              <IconButton label={t("matrix.cancel_reply") as string} size="sm" onClick={() => setReplyTo(null)}>
                <MdOutlineClose size={14} />
              </IconButton>
            </div>
          </Show>
          {/* The hub's chat box (ChatComposer), but plain text: that one writes
              bbcode and hub links, which mean nothing in Matrix. */}
          <form class="px-3 pb-3 pt-1 shrink-0" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <input ref={fileInput} type="file" multiple class="hidden"
              onChange={(e) => { const fs = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ""; sendFiles(fs); }} />
            <div class="hz-wire-compose rounded-2xl border border-rim bg-elevated focus-within:border-rim-strong transition-colors">
              <Textarea
                ref={textarea}
                class="block w-full max-h-40 p-3! border-0! shadow-none! field-sizing-content supports-[field-sizing:content]:resize-none"
                rows={1}
                value={draft()}
                placeholder={(encrypted() ? t("matrix.composer_encrypted") : t("matrix.composer")) as string}
                onInput={(e) => { setDraft(e.currentTarget.value); emoji.onTextareaInput(e.currentTarget); }}
                onBlur={() => emoji.close()}
                onPaste={(e) => {
                  const fs = [...(e.clipboardData?.files ?? [])];
                  if (fs.length) { e.preventDefault(); sendFiles(fs); }
                }}
                onKeyDown={(e) => {
                  if (e.isComposing) return;
                  if (emoji.onKeyDown(e)) {
                    if (e.key === "Enter" || e.key === "Tab") suggest(emoji.filtered()[emoji.activeIdx()]);
                    return;
                  }
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
                  if (e.key === "Escape" && replyTo()) { e.preventDefault(); setReplyTo(null); }
                }}
              />
              <div class="flex items-center gap-0.5 px-2 pb-1.5">
                <IconButton label={t("editor.attach_file_title") as string} size="sm" onClick={() => fileInput?.click()}>
                  <MdOutlineAttach_file size={16} />
                </IconButton>
                <IconButton label={t("editor.attach_browse_title") as string} size="sm" onClick={() => setPicking("hub")}>
                  <MdOutlineImage size={16} />
                </IconButton>
                <IconButton label={t("editor.cam_btn_title") as string} size="sm" onClick={() => setPicking("camera")}>
                  <MdOutlinePhoto_camera size={16} />
                </IconButton>
                <EmojiPicker unicode onSelect={insertEmoji} />
                <Button type="submit" size="sm" class="ml-auto" disabled={sending() || !draft().trim()} aria-label={t("matrix.send") as string}>
                  <MdOutlineSend size={16} />
                </Button>
              </div>
            </div>
          </form>
          {/* Portalled, so a minimized window doesn't hide it by itself. */}
          <Show when={onScreen() && emoji.open() && emoji.rect()}>
            <EmojiPopup entries={emoji.filtered()} anchorRect={emoji.rect()!} activeIdx={emoji.activeIdx()} onSelect={suggest} />
          </Show>
          <Show when={picking() === "hub"}>
            <FilePickerModal
              nick={currentNick()}
              accept="both"
              onClose={() => setPicking(null)}
              onSelectFiles={(files) => { setPicking(null); sendHubFiles(files.map((f) => shareTargetForFile(currentNick(), f).file)); }}
              onSelectPhotos={(photos) => { setPicking(null); sendHubFiles(photos.map((p) => shareTargetForPhoto(currentNick(), p).file)); }}
            />
          </Show>
          <Show when={picking() === "camera"}>
            <CameraCapture attachLabel={t("matrix.send") as string} onClose={() => setPicking(null)} onCapture={(files) => { setPicking(null); sendFiles(files); }} />
          </Show>
        </Show>
      </Show>
    </div>
  );
}
