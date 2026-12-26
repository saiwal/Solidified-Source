import { createSignal, onCleanup, createEffect, lazy, untrack } from "solid-js";
import { isolate } from "@utsukta/spa-core/lib/isolate";
import { useQuickActions, type QuickAction } from "../quick-actions";
import { toast } from "@utsukta/spa-core/store/toast";
import { useAuth, currentNick, channelKey, isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { useNavViewer } from "@utsukta/spa-core/store/nav-store";
import { openComposer } from "@/shared/views/modal-host";
import { createAttachmentStore } from "@/shared/editor/attachments/useAttachments";
import { bbcodeToInsert, appendInsert } from "@/shared/editor/attachments/insertHelpers";
import { CAPABILITIES, type EditorTab } from "@/shared/editor/types/editor.types";
import { type AclMode } from "@/shared/editor/components/AclPicker";
import { useAclState, useDefaultAclMode, splitAclEntries } from "@/shared/editor/components/useAclState";
import { storageGet, storageSet, storageDel } from "@utsukta/spa-core/lib/storage";
import { apiError } from "@utsukta/spa-core/lib/fetch";
import { getCsrfToken } from "@utsukta/spa-core/lib/csrf";
import { useMentionEmojiWiring } from "@/shared/editor/mention/useMentionEmojiWiring";
import { useI18n } from "@utsukta/spa-core/i18n";

// The quick post composer's state and behaviour (draft autosave, audience,
// uploads, submit, hand-off to the full composer), kept apart from its markup
// so an overlay theme can shadow HqComposer.tsx and restyle it without forking
// any of this. Refs: pass rootRef to the element that collapses/animates,
// bodyRef to the wrapper around RichEditor.

const DRAFT_KEY = () => channelKey("hz_hq_draft");
// Same surface and attachment pipeline as every other composer — this bar used
// to hand-roll its own contenteditable, which is where its base64 image paste
// and its dead link button came from. The toolbar is off ("none"): the action
// row below the surface is this bar's only chrome.
export const CAPS = CAPABILITIES.quick;

// This bar starts collapsed on two default pages; the editor (~47 KB gzipped)
// loads when it is first opened.
const loadEditor = () => import("@/shared/editor/core/RichEditor");
export const RichEditor = isolate(lazy(loadEditor));

export function useHqComposer() {
  const { t } = useI18n();
  const auth = useAuth();
  // Same rule as PostComposer: markdown when the channel has the feature on,
  // which is also what turns on RichEditor's live markdown rendering.
  const MIME = untrack(() => isFeatureEnabled("markdown")) ? "text/markdown" as const : "text/bbcode" as const;
  const viewer = useNavViewer();
  const quickActions = useQuickActions();
  const [body, setBody] = createSignal("");
  // Starts on the channel's own default audience, like classic's editor.
  const defaultAclMode = useDefaultAclMode();
  const acl = useAclState({ mode: untrack(defaultAclMode), resync: () => ({ mode: defaultAclMode() }) });
  const [submitting, setSubmitting] = createSignal(false);
  const [expanded, setExpandedRaw] = createSignal(false);
  // Swapping placeholder ↔ editor changes the card's height in one frame; glide
  // it instead. Solid patches the DOM synchronously on set, so measuring either
  // side of the setter gives the before/after heights.
  function setExpanded(v: boolean) {
    if (v === expanded()) return;
    const from = rootEl?.offsetHeight;
    setExpandedRaw(v);
    if (!rootEl || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    rootEl.animate(
      [{ height: `${from}px`, overflow: "hidden" }, { height: `${rootEl.offsetHeight}px`, overflow: "hidden" }],
      { duration: 200, easing: "ease-out" },
    );
  }
  // Editor first, so the glide measures it rather than an empty slot.
  const expand = () => loadEditor().then(() => setExpanded(true));
  const [tab, setTab] = createSignal<EditorTab>("wysiwyg");

  const attach = createAttachmentStore(untrack(currentNick), "hq:quick");

  // No AttachmentBar here — the bar is where an upload is normally inserted by
  // hand, so without it a pasted image would upload and then sit invisible.
  // Insert each image as soon as it's ready instead; files that aren't images
  // have no inline form and ride along as [attachment] tags at submit time.
  const inserted = new Set<string>();
  createEffect(() => attach.attachments().filter((a) => a.status === "ready" && a.isImage).map((a) => a.id), (ready) => {
    for (const id of ready) {
      if (inserted.has(id)) continue;
      inserted.add(id);
      // Updater form: writes are batched, so a plain body() read would miss
      // the insert just made for the previous image.
      setBody((b) => appendInsert(b, bbcodeToInsert(attach.insertBBCode(id), MIME)));
    }
  });

  // Load draft on mount
  storageGet<{ body?: string; aclMode?: string }>(untrack(DRAFT_KEY), {}).then((d) => {
    if (d.body && !body()) {
      setBody(d.body);
      void expand();
      // Only with a body: an empty draft is autosaved on every mount, and its
      // mode would otherwise pin the picker against the channel default.
      if (d.aclMode) acl.setMode(d.aclMode as AclMode);
    }
  });

  // Auto-save draft
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(() => ({ body: body(), aclMode: acl.mode() }), (snap) => {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => storageSet(DRAFT_KEY(), snap), 800);
  });
  onCleanup(() => clearTimeout(draftTimer));

  // ── Mention + emoji autocomplete ──────────────────────────────────────────
  const wiring = useMentionEmojiWiring({
    body,
    setBody,
    mimetype: () => MIME,
    tags: { channelNick: () => auth()?.nick ?? "", type: () => "posts" },
  });

  function onKeyDown(e: KeyboardEvent) {
    wiring.onKeyDown(e);
  }

  window.addEventListener("keydown", onKeyDown);
  onCleanup(() => window.removeEventListener("keydown", onKeyDown));

  let bodyEl: HTMLDivElement | undefined;
  let rootEl: HTMLDivElement | undefined;
  const rootRef = (el: HTMLDivElement) => { rootEl = el; };
  const bodyRef = (el: HTMLDivElement) => { bodyEl = el; };

  // Collapse on a click elsewhere on the page. The mention/emoji/ACL panels are
  // Portal-mounted to document.body, i.e. outside #root, so restricting this to
  // clicks inside #root leaves them working without listing them one by one.
  function onDocPointerDown(e: PointerEvent) {
    if (!expanded()) return;
    const target = e.target as Node | null;
    if (!target || !document.getElementById("root")?.contains(target)) return;
    if (rootEl?.contains(target)) return;
    setExpanded(false);
  }
  document.addEventListener("pointerdown", onDocPointerDown);
  onCleanup(() => document.removeEventListener("pointerdown", onDocPointerDown));

  async function expandAndFocus() {
    await expand();
    // RichEditor owns its surface and exposes no ref; the contenteditable is
    // the only focusable thing it renders inside this wrapper. The lazy
    // component may take a few frames to mount even with its chunk loaded.
    let tries = 30;
    const focus = () => {
      const el = bodyEl?.querySelector<HTMLElement>("[contenteditable]");
      if (el) el.focus();
      else if (tries--) requestAnimationFrame(focus);
    };
    requestAnimationFrame(focus);
  }

  async function handleSubmit() {
    if (!body().trim()) return;
    setSubmitting(true);

    // Images are already inline in the body ([zmg]/[img] from the bar's
    // onInsert); everything else rides as an [attachment] tag, which Item.php
    // strips back out into item.attach.
    const fileTags = attach.attachments()
      .filter((a) => a.status === "ready" && !a.isImage && (a.hash || a.resourceId))
      .map((a) => `[attachment]${a.hash ?? a.resourceId},0[/attachment]`)
      .join("\n");

    const mode = acl.mode();
    const payload: Record<string, unknown> = {
      body: fileTags ? `${body()}\n${fileTags}` : body(),
      mimetype: MIME,
      profile_uid: auth()!.uid,
    };

    if (mode === "public") {
      payload.scope = "public";
    } else if (mode === "connections") {
      payload.scope = "contacts";
    } else if (mode === "me") {
      payload.scope = "private";
    } else {
      if (acl.allowEntries().size === 0) {
        toast.error(t("editor.acl_custom_requires_allow"));
        setSubmitting(false);
        return;
      }
      payload.scope = "custom";
      const allow = splitAclEntries(acl.allowEntries());
      const deny = splitAclEntries(acl.denyEntries());
      payload.contact_allow = allow.contactIds;
      payload.group_allow = allow.groupIds;
      payload.contact_deny = deny.contactIds;
      payload.group_deny = deny.groupIds;
    }

    try {
      const csrf = await getCsrfToken();
      const res = await fetch("/spa/item", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw await apiError(res);
      const json = await res.json().catch(() => ({})) as { data?: { post?: unknown } };
      if (!json.data?.post) { toast.error(t("editor.server_failure")); return; }
      toast.success(t("editor.post_published"));
      resetComposer();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("editor.submit_failed"));
    } finally {
      setSubmitting(false);
    }
  }

  function resetComposer() {
    setBody("");
    attach.clear();
    inserted.clear();
    acl.reset();
    storageDel(DRAFT_KEY());
    setExpanded(false);
  }

  // Hand the draft (body + audience) to the full composer. Deny entries don't
  // carry — PostComposer has no initialDenyEntries.
  function openFull(extra: { initialPoll?: boolean } = {}) {
    setExpanded(false);
    openComposer({
      kind: "post",
      scope: "post:new", fresh: true,
      title: t("editor.new_post"),
      props: {
        profileUid: auth()!.uid,
        initialBody: body(),
        initialAclMode: acl.mode(),
        initialAllowEntries: acl.allowEntries(),
        onPosted: () => resetComposer(),
        ...extra,
      },
    });
  }

  // Same list as the quick-compose widget, plus a poll — which has no inline
  // UI here, so it hands off to the full composer with the panel already open.
  const actions = (): QuickAction[] => [
    ...quickActions(),
    {
      key: "poll",
      label: t("editor.poll_toggle"),
      icon: "poll",
      onClick: () => openFull({ initialPoll: true }),
    },
  ];

  return {
    t, auth, viewer, MIME, body, setBody, acl, submitting, expanded, tab, setTab,
    attach, wiring, rootRef, bodyRef, expandAndFocus, handleSubmit, resetComposer, openFull, actions,
  };
}

export type HqComposerState = ReturnType<typeof useHqComposer>;
