/**
 * PostComposer.tsx
 * Modal post composer for the Hubzilla SolidJS frontend.
 *
 * - Portal-mounted (always renders at document.body)
 * - Uses shared createComposerStore + RichEditor + EditorToolbar infrastructure
 * - ACL picker with per-connection allow/deny (contacts + groups)
 * - Expiry picker
 * - Draft auto-save to IndexedDB (via createComposerStore)
 * - Ctrl+Enter to post, Escape to close
 * - Submits to POST /spa/item (SPA Item handler) with JSON body + CSRF token
 */

import { createMemo, createSignal, onCleanup, useContext, Show, Loading, lazy, type Component, createEffect, untrack } from "solid-js";
import { BiRegularEraser } from "solid-icons/bi";
import { MdFillComment, MdFillComments_disabled, MdOutlineClose, MdOutlineMap, MdOutlineSchedule, MdOutlineTimer } from "solid-icons/md";
import { parseCoord, reverseGeocode, type Coord } from "@utsukta/spa-core/lib/osm";
import { useMapsEnabled } from "@utsukta/spa-core/lib/useOsmMap";
const MapPickerModal = lazy(() => import("../map/MapPickerModal"));
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { createComposerStore, resumeEdit } from "../store/createComposerStore";
import RichEditor from "../core/RichEditor";
import ComposerModal, { inNestedDialog } from "../components/ComposerModal";
import { ComposerFrameContext } from "@/shared/views/modal-host";
import ComposerShell from "../components/ComposerShell";
import OptionalFields from "../components/OptionalFields";
import { CAPABILITIES, type MimeType } from "../types/editor.types";
import type { EditPayload } from "@utsukta/spa-core/lib/item-api";
import AclPicker from "../components/AclPicker";
import DateTimePicker, { pickedToUtc } from "../components/DateTimePicker";
import type { AclMode } from "../components/AclPicker";
import { fetchMentionedGroups, type AclEntry } from "@/modules/network/api";
import { audienceOf, useAclState, useDefaultAclMode } from "../components/useAclState";
import { useCategoryTags } from "../components/useCategoryTags";
import CategoryTagsField from "../components/CategoryTagsField";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { fetchCategories } from "@/shared/stream/components/CategoryWidget";
import { usePollState } from "../poll/usePollState";
import PollToggleButton from "../poll/PollToggleButton";
import PollPanel from "../poll/PollPanel";
import { useMentionEmojiWiring } from "../mention/useMentionEmojiWiring";
import { mentionedAddrs } from "../mention/mentionTag";
import MentionEmojiPopups from "../mention/MentionEmojiPopups";
import SummaryField from "../components/SummaryField";
import { ToggleButton, PopoverButton } from "../components/buttons";
import ComposerActionBar from "../components/ComposerActionBar";
import AttachmentBar from "../attachments/AttachmentBar";
import { createAttachmentStore } from "../attachments/useAttachments";
import { useAttachmentActions } from "../attachments/useAttachmentActions";
import { currentNick, isFeatureEnabled, isLocalOnlyPostsEnabled, isLocalUser, postFooter } from "@utsukta/spa-core/store/auth-store";
import { bbcodeToInsert, patchInsertedAlt, missingVideoEmbeds, patchInsertedPoster, appendInsert } from "../attachments/insertHelpers";
import type { FileAcl } from "@/modules/files/api";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import { useEncrypt } from "../useEncrypt";
import EncryptToggle from "../components/EncryptToggle";
import FooterButton from "../components/FooterButton";
// Lazy: these panels are only ever shown once a user opts into encrypting or
// decrypting, so their code (and the libsodium-wrappers dependency it
// eventually triggers via postCrypto.ts) shouldn't sit in every composer's
// initial bundle.
import { underlineFieldClass } from "../lib/fieldStyles";
import { Button } from "@ui/Button";
import { Input } from "@ui/Field";
import { Toggle } from "@ui/Toggle";
import { isAction } from "@utsukta/spa-core/lib/shortcuts";

// ─── Types ────────────────────────────────────────────────────────────────────

export type { AclMode };

export interface ComposerProps {
  open: boolean;
  onClose: () => void;
  /** Hubzilla channel_id — required by Item::post() for ownership/permissions */
  profileUid: number;
  onPosted?: (itemId: number) => void;
  initialBody?: string;
  initialAclMode?: AclMode;
  /** Start with "only deliver to mentioned groups" on. */
  initialGroupOnly?: boolean;
  initialAllowEntries?: Set<string>;
  /** Entries the caller already knows about (e.g. a DM recipient) so their
   *  allow/deny chip resolves to a name/photo immediately. */
  initialResolvedEntries?: AclEntry[];
  parentId?: number;
  /** Open with the poll panel already on (the quick bar's poll button). */
  initialPoll?: boolean;
  /** Hide the ACL picker and lock scope to "connections" (channel owner's default).
   *  Use when the poster is a visitor — they don't control the wall's privacy. */
  hideAcl?: boolean;
  /** Set when posting to someone else's wall: core's status_editor() gates
   *  features and location on the *owner*, uploads into the owner's storage
   *  (wall_attach/<owner>, which checks write_storage), and turns a post to a
   *  group actor into a DM to the forum. */
  wallOwner?: {
    nick: string;
    name: string;
    isGroup: boolean;
    allowLocation: boolean;
    writeStorage: boolean;
    features: Record<string, boolean>;
  };
  /** Override the draft/attachment scope key (default "post:new" /
   *  "post:reply:<parentId>"). Pass a distinct key for special flows like
   *  reshares so their autosave never clobbers the regular composer draft. */
  scopeKey?: string;

  // ── Edit mode ─────────────────────────────────────────────────────────────
  // Setting onSubmitEdit turns the composer into an editor for an existing
  // item: it hands the changed fields back instead of POSTing to /spa/item, so
  // the caller keeps ownership of the refresh (see StreamHandlers.onEdit).
  // Only content fields are editable — privacy, expiry, scheduling and polls
  // are properties of the original post and stay as stored, so their controls
  // are hidden rather than shown with values that wouldn't be saved.
  onSubmitEdit?: (fields: EditPayload) => Promise<void>;
  /** The item being edited: its audience is who reads the result. */
  editUuid?: string;
  /** Seed values for edit mode — fetch them from /spa/item/:uuid/compose. */
  initialTitle?: string;
  initialSummary?: string;
  initialCategory?: string;
  initialMimetype?: MimeType;
}

// ─── Component ────────────────────────────────────────────────────────────────

const PostComposer: Component<ComposerProps> = (props) => {
  const { t } = useI18n();
  const caps = CAPABILITIES.post;
  const isEdit = () => !!props.onSubmitEdit;

  // Format for a *new* post: markdown when the "Markdown" feature is on. That
  // is the mdpost addon's own toggle (Settings -> Features -> Editor); the SPA
  // deliberately does not add a second one. The flag only reaches the client
  // when that addon is loaded, since /spa/pconfig builds its feature map from
  // get_features() — so the addon gates the feature and its toggle gates the
  // composer.
  //
  // Markdown is input-only: a post is stored as bbcode and edited as bbcode,
  // as in core.
  const feature = (name: string) =>
    props.wallOwner ? props.wallOwner.features[name] === true : isFeatureEnabled(name);

  const postMimetype = (): MimeType =>
    !isEdit() && feature("markdown") ? "text/markdown" : "text/bbcode";

  // ── Scope (shared by both stores for matching IDB keys) ───────────────────
  const scope = untrack(() =>
    props.scopeKey ??
    (props.parentId ? `post:reply:${props.parentId}` : "post:new"));

  // ── Attachment store ───────────────────────────────────────────────────────
  // A visitor uploads into the wall owner's storage, as core's jot does —
  // core's fix_attached_permissions() only finds files with uid = owner.
  // Browsing is off for them: it would pick the visitor's own files.
  const attachNick = untrack(() => props.wallOwner?.nick ?? currentNick());
  const canAttach = untrack(() => !props.wallOwner || props.wallOwner.writeStorage);
  const attach = untrack(() => createAttachmentStore(attachNick, scope));
  // Owned here so the editor toolbar and the attachment bar drive the same
  // upload/browse/camera flows (the buttons live in the toolbar now).
  const attachActions = useAttachmentActions(() => attach, () => attachNick, () => "both", !props.wallOwner);

  // ── ACL state ───────────────────────────────────────────────────────────────
  const defaultAclMode = useDefaultAclMode();
  const acl = useAclState({
    mode: props.hideAcl ? "connections" : (props.initialAclMode ?? defaultAclMode()),
    allowEntries: props.initialAllowEntries,
    // Only the channel default is late-bound; an explicit mode stays put.
    resync: props.hideAcl || props.initialAclMode
      ? undefined
      : () => ({ mode: defaultAclMode(), allowEntries: props.initialAllowEntries }),
  });
  const [expiry, setExpiry] = createSignal("");

  // ── Location / delayed publish / comment lock ─────────────────────────────
  const [locationOpen, setLocationOpen] = createSignal(false);
  const [location, setLocation] = createSignal("");
  const [coord, setCoord] = createSignal("");
  const [locating, setLocating] = createSignal(false);
  const [mapPickOpen, setMapPickOpen] = createSignal(false);
  const mapsOn = useMapsEnabled();
  const pickOnMap = (c: Coord) => {
    setCoord(`${c.lat} ${c.lon}`);
    // Name the spot too, unless the user already typed one.
    if (!location().trim()) void reverseGeocode(c).then((n) => { if (n && !location().trim()) setLocation(n); }).catch(() => {});
  };
  const [publishAt, setPublishAt] = createSignal("");
  const [noComment, setNoComment] = createSignal(false);
  const [localOnly, setLocalOnly] = createSignal(false);
  // Off unless the caller asks (Network's "Post to forum"). Offered only once
  // the body mentions a group (Lemmy community, forum); the server checks that
  // again before narrowing anything — GroupOnly.php.
  const [groupOnly, setGroupOnly] = createSignal(untrack(() => !!props.initialGroupOnly));

  // Footer of this post; null = the channel's saved one. The server adds it,
  // and never to a DM (people but no group, which "only me" is too).
  const [footerOn, setFooterOn] = createSignal(true);
  const [footerText, setFooterText] = createSignal<string | null>(null);
  const footer = () => footerText() ?? postFooter();
  const footerOffered = () => {
    if (!isLocalUser() || props.parentId || isEdit() || props.hideAcl || props.wallOwner || acl.mode() === "me") return false;
    const allow = acl.mode() === "custom" ? [...acl.allowEntries()] : [];
    return !allow.length || allow.some((k) => k.startsWith("g:"));
  };

  function geotag() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Core stores browser coordinates as "lat lon" (jot_geotag.tpl)
        setCoord(`${pos.coords.latitude} ${pos.coords.longitude}`);
        setLocating(false);
      },
      () => setLocating(false),
    );
  }

  // ── Poll state ─────────────────────────────────────────────────────────────
  const poll = usePollState(!!props.initialPoll);

  // ── Sync ACL to attachment store ───────────────────────────────────────────
  createEffect(() => ({ mode: acl.mode(), allow: [...acl.allowEntries()], deny: [...acl.denyEntries()] }), ({ mode, allow, deny }) => {
    if (mode === "connections") {
      attach.setAcl(null); // leave files at channel defaults
      return;
    }
    const fileAcl: FileAcl = { allow_cid: [], allow_gid: [], deny_cid: [], deny_gid: [] };
    if (mode === "me") {
      fileAcl.scope = "private";
    } else if (mode === "custom") {
      for (const key of allow) {
        const [type, ...rest] = key.split(":");
        const xid = rest.join(":");
        if (type === "c") fileAcl.allow_cid.push(xid);
        if (type === "g") fileAcl.allow_gid.push(xid);
      }
      for (const key of deny) {
        const [type, ...rest] = key.split(":");
        const xid = rest.join(":");
        if (type === "c") fileAcl.deny_cid.push(xid);
        if (type === "g") fileAcl.deny_gid.push(xid);
      }
    }
    // mode === "public": all arrays stay empty (public)
    attach.setAcl(fileAcl);
  });

  // ── Composer store ─────────────────────────────────────────────────────────

  const store = createComposerStore(
    async (body, meta) => {
      // ── Append [attachment] BBCode tags for all attached files/photos ────────
      // Item.php strips these tags from the body and stores them in item.attach.
      // Photos use resource_id (= hash in the attach table) as the identifier.
      // inline via [img] when the user clicks Insert; files always auto-append.
      const fileTags = attach.attachments()
        .filter((a) => a.status === "ready" && !a.isImage && (a.hash || a.resourceId))
        .map((a) => `[attachment]${a.hash ?? a.resourceId},0[/attachment]`)
        .join("\n");
      // Videos never Inserted still get a player (and their poster), not
      // just a file chip. The [attachment] tag stays: it's what makes core
      // fix the video's ACL and federate it as an AP attachment.
      const videoTags = missingVideoEmbeds(body, attach.attachments(), attach.insertBBCode);
      const augmentedBody = [body, videoTags && bbcodeToInsert(videoTags, store.mimetype()), fileTags]
        .filter(Boolean).join("\n");

      // ── Edit: hand the content fields back and let the caller save ────────
      // `category` is authoritative when sent, including empty — that is what
      // makes removing every category possible (see Item.php editItem()). But
      // sending it is only safe when we actually know the item's categories:
      // `initialCategory === undefined` means the caller could not load them
      // (a failed /compose fetch), and sending "" then would silently delete
      // every category on the post. Omitting the key tells the server to leave
      // them alone. Still send whatever the user typed, so an addition made in
      // a degraded editor isn't thrown away.
      const cat = meta.category ?? "";
      const catKnown = props.initialCategory !== undefined;
      if (props.onSubmitEdit) {
        await props.onSubmitEdit({
          body: augmentedBody,
          title: meta.title ?? "",
          summary: meta.summary ?? "",
          ...(catKnown || cat ? { category: cat } : {}),
          mimetype: meta.mimetype ?? "text/bbcode",
        });
        toast.success(t("editor.post_updated"));
        attach.clear();
        props.onClose();
        return;
      }

      // ── Build ACL scope ──
      const mode = acl.mode();
      const payload: Record<string, unknown> = {
        body: augmentedBody,
        mimetype: meta.mimetype ?? "text/bbcode",
        profile_uid: props.profileUid,
      };
      if (meta.title) payload.title = meta.title;
      if (meta.summary) payload.summary = meta.summary;
      if (meta.category) payload.category = meta.category;
      if (expiry()) payload.expire = pickedToUtc(expiry());
      if (location().trim()) payload.location = location().trim();
      if (coord()) payload.coord = coord();
      if (publishAt()) {
        payload.created = pickedToUtc(publishAt());
        payload.delayed = 1;
      }
      if (noComment()) payload.nocomment = 1;
      if (localOnly()) payload.local_only = 1;
      if (groupOnly() && mode === "public") payload.group_only = 1;
      if (footerOffered()) payload.footer = footerOn() ? footer().trim() : "";

      if (mode === "public") {
        payload.scope = "public";
      } else if (mode === "connections") {
        payload.scope = "contacts";
      } else if (mode === "me") {
        payload.scope = "private";
      } else {
        payload.scope = "custom";
        const contactAllow: string[] = [];
        const groupAllow: string[] = [];
        const contactDeny: string[] = [];
        const groupDeny: string[] = [];
        for (const key of acl.allowEntries()) {
          const [type, ...rest] = key.split(":");
          const xid = rest.join(":");
          if (type === "c") contactAllow.push(xid);
          if (type === "g") groupAllow.push(xid);
        }
        for (const key of acl.denyEntries()) {
          const [type, ...rest] = key.split(":");
          const xid = rest.join(":");
          if (type === "c") contactDeny.push(xid);
          if (type === "g") groupDeny.push(xid);
        }
        payload.contact_allow = contactAllow;
        payload.group_allow = groupAllow;
        payload.contact_deny = contactDeny;
        payload.group_deny = groupDeny;
      }

      // ── Poll ──
      const pollPayload = poll.toFormPayload();
      if (pollPayload) {
        payload.poll_answers = pollPayload.answers;
        payload.poll_expire_value = pollPayload.expireValue;
        payload.poll_expire_unit = pollPayload.expireUnit;
        payload.poll_multiple_answers = pollPayload.multiple ? 1 : 0;
      }

      const res = await apiFetch("/spa/item", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message ?? `HTTP ${res.status}`);
      }
      const json = (await res.json().catch(() => ({}))) as {
        data?: { post?: { iid?: number } };
        queued?: boolean;
      };
      if (!json.data?.post) {
        throw new Error(t("editor.server_failure"));
      }

      // Queued offline (lib/outbox.ts) — the outbox says so itself.
      if (!json.queued) toast.success(publishAt() ? t("editor.post_scheduled") : t("editor.post_published"));
      props.onPosted?.(json.data.post.iid ?? 0);
      attach.clear();
      props.onClose();
    },
    scope,
    // Seeds, read once.
    untrack(() => ({
      initialBody: props.initialBody,
      initialTitle: props.initialTitle,
      initialSummary: props.initialSummary,
      initialCategory: props.initialCategory,
      initialMimetype: props.initialMimetype ?? postMimetype(),
      // Autosaved every 5s of quiet — the manual "Save as draft" button is gone.
      audience: () => (props.onSubmitEdit ? (props.editUuid ? { item: props.editUuid } : undefined) : audienceOf(acl)),
    autosaveExtra: buildDraftExtra,
      // An edit keeps only its local snapshot: the drafts widget lists a
      // post:edit draft but cannot reopen one (see its isLoadable).
      // A remote/guest visitor has no channel here for /spa/drafts.
      autosave: !props.onSubmitEdit && !!currentNick(),
      mergeDraft: props.onSubmitEdit ? resumeEdit : undefined,
      validate: () => {
        if (props.onSubmitEdit) return; // ACL and poll are not editable
        if (acl.mode() === "custom" && acl.allowEntries().size === 0) {
          throw new Error(t("editor.acl_custom_requires_allow"));
        }
        poll.toFormPayload(); // throws on fewer than two answers
      },
    })),
  );

  const [mentionedGroups] = createQueryResource(
    "mention-groups",
    () => (acl.mode() === "public" && !props.hideAcl && !props.parentId && !isEdit() && mentionedAddrs(store.body()).join(",")) || false,
    fetchMentionedGroups,
  );
  // Matched against the body: the last answer stays while a new one loads.
  const namedGroups = createMemo(() => {
    const groups = mentionedGroups() ?? [];
    return acl.mode() === "public" && groups.length
      ? mentionedAddrs(store.body()).filter((a) => groups.includes(a))
      : [];
  });

  // ── Draft extra — the type-specific fields createComposerStore doesn't
  // know about (ACL, expiry, location, delayed publish, no-comment, poll) ──
  function buildDraftExtra(): Record<string, unknown> {
    const mode = acl.mode();
    const extra: Record<string, unknown> = {
      aclMode: mode,
      expiry: expiry(),
      location: location(),
      coord: coord(),
      publishAt: publishAt(),
      noComment: noComment(),
      localOnly: localOnly(),
      // Not "groupOnly": drafts saved while it was on by default hold true there.
      onlyGroups: groupOnly(),
      noFooter: !footerOn(),
      footerText: footerText(),
    };
    if (mode === "custom") {
      extra.allow = [...acl.allowEntries()];
      extra.deny = [...acl.denyEntries()];
    }
    if (poll.enabled()) {
      extra.poll = { answers: poll.answers(), expireValue: poll.expireValue(), expireUnit: poll.expireUnit(), multiple: poll.multiple() };
    }
    return extra;
  }

  createEffect(() => store.restoredExtra(), (extra) => {
    if (!extra) return;
    if (typeof extra.aclMode === "string") acl.setMode(extra.aclMode as AclMode);
    if (Array.isArray(extra.allow)) acl.setAllowEntries(new Set(extra.allow as string[]));
    if (Array.isArray(extra.deny)) acl.setDenyEntries(new Set(extra.deny as string[]));
    if (typeof extra.expiry === "string") setExpiry(extra.expiry);
    if (typeof extra.location === "string") setLocation(extra.location);
    if (typeof extra.coord === "string") setCoord(extra.coord);
    if (typeof extra.publishAt === "string") setPublishAt(extra.publishAt);
    if (typeof extra.noComment === "boolean") setNoComment(extra.noComment);
    if (typeof extra.localOnly === "boolean") setLocalOnly(extra.localOnly);
    if (typeof extra.onlyGroups === "boolean") setGroupOnly(extra.onlyGroups);
    if (typeof extra.noFooter === "boolean") setFooterOn(!extra.noFooter);
    if (typeof extra.footerText === "string") setFooterText(extra.footerText);
    const p = extra.poll as { answers: string[]; expireValue: string; expireUnit: string; multiple?: boolean } | undefined;
    if (p) {
      poll.setEnabled(true);
      // Writes are batched: answers() wouldn't grow inside the loop, so the
      // missing rows are counted once up front.
      for (let k = poll.answers().length; k < p.answers.length; k++) poll.addAnswer();
      p.answers.forEach((a, i) => poll.updateAnswer(i, a));
      poll.setExpireValue(p.expireValue);
      poll.setExpireUnit(p.expireUnit);
      poll.setMultiple(!!p.multiple);
    }
  });

  // ── Encrypt ─────────────────────────────────────────────────────────────────
  const enc = useEncrypt(() => store.body(), store.setBody);

  // ── Category tags ──────────────────────────────────────────────────────────
  const [existingCategories] = createQueryResource(
    "composer-categories",
    () => ({ channelNick: currentNick(), type: "posts" as const }),
    fetchCategories,
  );
  const categoryTags = useCategoryTags(
    store.category,
    store.setCategory,
    () => (existingCategories() ?? []).map((c) => c.name),
  );

  // ── Reset ──────────────────────────────────────────────────────────────────
  function resetAll() {
    store.reset();
    attach.clear();
    acl.reset();
    setExpiry("");
    setLocationOpen(false);
    setLocation("");
    setCoord("");
    setPublishAt("");
    setNoComment(false);
    setLocalOnly(false);
    setGroupOnly(!!props.initialGroupOnly);
    setFooterOn(true);
    setFooterText(null);
    poll.reset();
    categoryTags.setPendingCategory("");
    enc.reset();
  }

  // ── Mention + emoji autocomplete ──────────────────────────────────────────
  const wiring = useMentionEmojiWiring({
    body: store.body,
    setBody: store.setBody,
    mimetype: store.mimetype,
    tags: { channelNick: () => currentNick(), type: () => "posts" },
  });

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────
  // Escape minimizes a hosted composer (recoverable from the dock) and closes
  // a locally-mounted one, matching ComposerModal.dismiss.
  const frame = useContext(ComposerFrameContext);

  function onKey(e: KeyboardEvent) {
    if (inNestedDialog(e)) return;
    if (wiring.onKeyDown(e)) return;
    if (e.key === "Escape") {
      if (frame) frame.setMode("min");
      else props.onClose();
      return;
    }
    if (isAction(e, "composer.send")) {
      void store.submit();
    }
  }

  createEffect(() => !!props.open && frame?.mode() !== "min", (live) => {
    // Gated on the frame mode too: a minimized composer is still mounted, so
    // without this every pill in the dock would keep a live document listener —
    // one Escape would minimize them all and Ctrl+Enter would post from a
    // composer nobody can see.
    if (live) document.addEventListener("keydown", onKey);
    else document.removeEventListener("keydown", onKey);
  });
  onCleanup(() => document.removeEventListener("keydown", onKey));

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Show when={props.open}>
      <ComposerModal
        title={
          isEdit()
            ? t("editor.edit_post")
            : props.parentId
              ? t("editor.reply_header")
              : props.wallOwner
                ? t(props.wallOwner.isGroup ? "editor.post_to_forum" : "editor.post_to_wall", { name: props.wallOwner.name })
                : t("editor.new_post")
        }
        ariaLabel={t("editor.composer_label")}
        onClose={props.onClose}
        helpTarget="composing-posts"
        manageEscape={false}
      >
        {/* Single flex-col root for all body content — mirrors ArticleComposer's
            structure exactly (one flex-1 min-h-0 wrapper containing the
            shrink-0/flex-1/shrink-0 groups), rather than passing them as
            separate top-level children of ComposerModal's body. */}
        <ComposerShell
          class="p-3"
          head={
            <Show when={caps.title}>
              <Input
                class="hz-composer-title w-full font-bold"
                type="text"
                placeholder={t("editor.title_placeholder")}
                value={store.title()}
                onInput={(e) => store.setTitle(e.currentTarget.value)}
              />
            </Show>
          }
          // A reply has no optional fields — no aside, so no empty side column.
          aside={props.parentId ? undefined : (
            <OptionalFields
              fields={[
                {
                  id: "summary",
                  label: t("editor.summary_label"),
                  when: () => caps.summary,
                  filled: () => !!store.summary().trim(),
                  summary: () => store.summary().trim(),
                  render: () => (
                    <SummaryField
                      value={store.summary}
                      onInput={store.setSummary}
                      placeholder={t("editor.post_summary_placeholder")}
                      class={`w-full px-0 py-1.5 text-sm text-txt placeholder:text-muted resize-none ${underlineFieldClass}`}
                    />
                  ),
                },
                {
                  id: "categories",
                  label: t("editor.categories_label"),
                  when: () => caps.category && (!props.wallOwner || feature("categories")),
                  filled: () => categoryTags.categoryTags().length > 0,
                  summary: () => categoryTags.categoryTags().join(", "),
                  render: () => (
                    <CategoryTagsField
                      tags={categoryTags.categoryTags}
                      pending={categoryTags.pendingCategory}
                      onPendingInput={categoryTags.setPendingCategory}
                      onKeyDown={categoryTags.onCategoryKeyDown}
                      onRemove={categoryTags.removeCategoryTag}
                      onBlur={() => {
                        if (categoryTags.pendingCategory().trim()) {
                          categoryTags.addCategoryTag(categoryTags.pendingCategory());
                        }
                      }}
                      suggestions={categoryTags.suggestions}
                      activeSuggestion={categoryTags.activeSuggestion}
                      onSelectSuggestion={categoryTags.addCategoryTag}
                      placeholder={t("editor.category_placeholder")}
                      showLabel
                      hideLabel
                    />
                  ),
                },
              ]}
            />
          )}
          editor={
          <div ref={wiring.wrapperRef} class="flex flex-col flex-1 min-h-0">
            <RichEditor
              attach={canAttach ? attachActions : undefined}
              onImageAlt={(src, alt) => attach.setAltByUrl(src, alt)}
              body={store.body()}
              onInput={store.setBody}
              capabilities={caps}
              tab={store.tab()}
              onTabChange={store.setTab}
              mimetype={store.mimetype()}
              onCtrlEnter={() => { if (!wiring.mention.open()) void store.submit(); }}
              onPasteFiles={(files) => { if (canAttach) attach.addUploads(files); }}
              placeholder={props.parentId ? t("editor.write_reply_placeholder") : t("editor.write_placeholder")}
              minHeight="150px"
              fill
            />
            {/* Also shown while editing: editItem() extracts the appended
                [attachment] tags and merges them onto the item's existing
                attach column, same as createPost(). Detaching an existing file
                still isn't possible — the edit seed only carries the body.
                ponytail: add-only attachments on edit; seed the bar from
                item.attach if removing files matters. */}
            <Show when={canAttach}>
            <AttachmentBar
              store={attach}
              actions={attachActions}
              nick={attachNick}
              accept="both"
              onInsert={(bbcode) => {
                store.setBody(appendInsert(store.body(), bbcodeToInsert(bbcode, store.mimetype())));
              }}
              onAltChange={(att) => {
                store.setBody(patchInsertedAlt(store.body(), att));
              }}
              onPosterChange={(att) => store.setBody(patchInsertedPoster(store.body(), att))}
            />
            </Show>
          </div>

          }
          panels={
            <>
              {/* ── Editor area — fills the remaining modal height; the surface
                   inside RichEditor scrolls internally past long text while the
                   bottom-docked toolbar stays put. ── */}
              {/* The editor region's height floor belongs to ComposerShell
                  (useEditorFloor) — it varies by host mode. */}
              {/* ── Poll panel ── */}
              <Show when={caps.poll && poll.enabled()}>
                <PollPanel poll={poll} />
              </Show>

              {/* Group-only delivery: who receives the post, so it is spelled
                  out in a line of its own, never an icon or a menu row. */}
              <Show when={namedGroups().length > 0 && !localOnly()}>
                <Toggle
                  class="rounded-lg border border-accent bg-accent/10 px-3 py-1.5!"
                  label={t("editor.group_only_line", { groups: namedGroups().join(", ") })}
                  hint={t("editor.group_only_hint")}
                  checked={groupOnly()}
                  onChange={setGroupOnly}
                />
              </Show>
            </>
          }
          actions={
            <ComposerActionBar
              leading={
                <>
              {/* ACL Picker — hidden for visitors posting to another channel's
                  wall (replaced by a note), and entirely absent when editing,
                  where privacy isn't among the editable fields. */}
              <Show when={!isEdit()}>
                <Show
                  when={!props.hideAcl}
                  fallback={
                    <span class="text-xs text-muted px-1">
                      {t(props.wallOwner?.isGroup ? "editor.posting_to_forum" : "editor.posting_to_wall")}
                    </span>
                  }
                >
                  <AclPicker
                    dataTour="post.composer.acl"
                    mode={acl.mode()}
                    onModeChange={acl.setMode}
                    allowEntries={acl.allowEntries()}
                    denyEntries={acl.denyEntries()}
                    onToggle={acl.toggleEntry}
                    onClear={acl.clearEntries}
                    seedEntries={props.initialResolvedEntries}
                  />
                </Show>
              </Show>

              {/* Local-only (undelivered) post — gated behind Settings → Privacy
                  opt-in; hidden for wall-to-wall visitor posts since delivery
                  gates on the poster, not the wall owner (same reasoning as
                  the hidden ACL picker above). */}
              <Show when={isLocalOnlyPostsEnabled() && !props.hideAcl && !props.parentId && !isEdit()}>
                <ToggleButton
                  active={localOnly()}
                  onClick={() => setLocalOnly((v) => !v)}
                  title={t("editor.local_only_toggle")}
                  label={t("editor.local_only_short")}
                >
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.542-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                  </svg>
                </ToggleButton>
              </Show>
                </>
              }
              tools={
                <>
              {/* Poll toggle */}
              <Show when={caps.poll && !props.parentId && !isEdit()}>
                <PollToggleButton
                  active={poll.enabled()}
                  onToggle={() => poll.setEnabled((p) => !p)}
                />
              </Show>

              <Show when={footerOffered()}>
                <FooterButton on={footerOn()} onToggle={setFooterOn} text={footer()} onText={setFooterText} />
              </Show>

              {/* Disable comments — gated behind Settings → Features → Disable Comments */}
              <Show when={feature("disable_comments") && !props.parentId && !isEdit()}>
                <ToggleButton
                  active={noComment()}
                  onClick={() => setNoComment((v) => !v)}
                  title={t("editor.nocomment_toggle")}
                  label={t(noComment() ? "editor.nocomment_short" : "editor.comments_short")}
                >
                  {noComment() ? <MdFillComments_disabled class="w-3.5 h-3.5 shrink-0" /> : <MdFillComment class="w-3.5 h-3.5 shrink-0" />}
                </ToggleButton>
              </Show>
                </>
              }
              menuSet={[
                expiry() && t("editor.expire_at"),
                (location().trim() || coord()) && t("editor.location_toggle"),
                publishAt() && t("editor.publish_at"),
              ].filter(Boolean).join(", ")}
              menu={
                <>
              {/* Expiry — gated behind Settings → Features → Content Expiration */}
              <Show when={feature("content_expire") && !props.parentId && !isEdit()}>
                <DateTimePicker
                  value={expiry()}
                  onChange={setExpiry}
                  min={() => new Date()}
                  icon={<MdOutlineTimer size={14} />}
                  title={t("editor.expire_at")}
                  placeholder={t("editor.expire_at")}
                />
              </Show>

              {/* Location — a popover rather than a band in the body, like the
                  toolbar's link button; it is set once and rarely revisited. */}
              <Show when={!props.wallOwner || props.wallOwner.allowLocation}>
              <PopoverButton
                title={t("editor.location_toggle")}
                open={locationOpen}
                setOpen={setLocationOpen}
                active={locationOpen() || !!location().trim() || !!coord()}
                icon={
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <circle cx="12" cy="11" r="3" stroke-width="2" />
                  </svg>
                }
              >
                <div class="flex flex-col gap-2">
                  <Input
                    class="w-full"
                    type="text"
                    value={location()}
                    placeholder={t("editor.location_placeholder")}
                    onInput={(e) => setLocation(e.currentTarget.value)}
                  />
                  <Show
                    when={!locating()}
                    fallback={
                      <span class="flex items-center gap-1.5 px-2 py-1 text-xs text-muted">
                        <svg class="w-3.5 h-3.5 shrink-0 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="9" stroke-width="2" class="opacity-25" />
                          <path stroke-linecap="round" stroke-width="2" d="M21 12a9 9 0 00-9-9" />
                        </svg>
                        {t("editor.location_locating")}
                      </span>
                    }
                  >
                  <Show
                    when={!coord()}
                    fallback={
                      <button
                        type="button"
                        onClick={() => setCoord("")}
                        title={t("editor.location_clear_coord")}
                        class="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs border bg-accent/10 text-accent border-accent/30 hover:opacity-80 transition-opacity"
                      >
                        <MdOutlineClose class="w-3.5 h-3.5 shrink-0" />
                        {coord().split(" ").map((c) => Number(c).toFixed(3)).join(", ")}
                      </button>
                    }
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={geotag}
                      title={t("editor.location_use_browser")}
                    >
                      <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="3" stroke-width="2" />
                        <path stroke-linecap="round" stroke-width="2" d="M12 2v3m0 14v3M2 12h3m14 0h3" />
                      </svg>
                      {t("editor.location_use_browser")}
                    </Button>
                  </Show>
                  </Show>
                  <Show when={mapsOn()}>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => { setLocationOpen(false); setMapPickOpen(true); }}
                    >
                      <MdOutlineMap class="w-3.5 h-3.5 shrink-0" />
                      {t("editor.location_pick_map")}
                    </Button>
                  </Show>
                </div>
              </PopoverButton>
              <Show when={mapPickOpen()}>
                <Loading>
                  <MapPickerModal
                    initial={parseCoord(coord())}
                    onPick={pickOnMap}
                    actionLabel={t("editor.location_set")}
                    onClose={() => setMapPickOpen(false)}
                  />
                </Loading>
              </Show>
              </Show>

              {/* Delayed publish — gated behind Settings → Features → Delayed Posting */}
              <Show when={feature("delayed_posting") && !props.parentId && !isEdit()}>
                <DateTimePicker
                  value={publishAt()}
                  onChange={setPublishAt}
                  min={() => new Date()}
                  icon={<MdOutlineSchedule size={14} />}
                  title={t("editor.publish_at")}
                  placeholder={t("editor.publish_at")}
                />
              </Show>

              {/* Encrypt toggle — gated behind Settings → Features → Content Encryption */}
              <Show when={feature("content_encrypt") && !props.parentId}>
                <EncryptToggle enc={enc} body={store.body} />
              </Show>

              <ToggleButton onClick={resetAll} title={t("editor.clear_composer")}>
                <BiRegularEraser class="w-3.5 h-3.5 shrink-0" />
              </ToggleButton>
                </>
              }
              submitDisabled={store.submitting() || attach.uploading()}
              onSubmit={() => void store.submit()}
              submitLabel={
                store.submitting()
                  ? t(isEdit() ? "editor.saving" : "editor.posting")
                  : t(isEdit() ? "editor.save_changes" : "editor.post_btn")
              }
            />
          }
        />
      </ComposerModal>

      {/* No Portal around this: each popup portals itself to topLayer().
          Nesting portals left the inner one hosted on <body>, outside the
          app root, so Solid's delegated onMouseDown never fired. */}
      <MentionEmojiPopups wiring={wiring} />
    </Show>
  );
};

export default PostComposer;
