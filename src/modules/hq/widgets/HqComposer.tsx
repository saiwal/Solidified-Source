import { createSignal, onCleanup, Show, For, createEffect, untrack } from "solid-js";
import { MdOutlinePerson, MdOutlineCleaning_services, MdOutlineOpen_in_full } from "solid-icons/md";
import { useQuickActions, type QuickAction } from "../quick-actions";
import { getNavIcon } from "@/shared/views/NavItem";
import { toast } from "@utsukta/spa-core/store/toast";
import { useAuth, currentNick, channelKey, isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { useNavViewer } from "@utsukta/spa-core/store/nav-store";
import { animateIn } from "@utsukta/spa-core/lib/motion-presets";
import { openComposer } from "@/shared/views/modal-host";
import RichEditor from "@/shared/editor/core/RichEditor";
import { createAttachmentStore } from "@/shared/editor/attachments/useAttachments";
import { bbcodeToInsert, appendInsert } from "@/shared/editor/attachments/insertHelpers";
import { CAPABILITIES, type EditorTab } from "@/shared/editor/types/editor.types";
import AclPicker, { type AclMode } from "@/shared/editor/components/AclPicker";
import { useAclState, useDefaultAclMode, splitAclEntries } from "@/shared/editor/components/useAclState";
import { storageGet, storageSet, storageDel } from "@utsukta/spa-core/lib/storage";
import { apiError } from "@utsukta/spa-core/lib/fetch";
import { getCsrfToken } from "@utsukta/spa-core/lib/csrf";
import { useMentionEmojiWiring } from "@/shared/editor/mention/useMentionEmojiWiring";
import MentionEmojiPopups from "@/shared/editor/mention/MentionEmojiPopups";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Button, IconButton } from "@ui/Button";
import { WidgetShell } from "@ui/WidgetShell";
import { Avatar } from "@ui/Avatar";

const DRAFT_KEY = () => channelKey("hz_hq_draft");
// Same surface and attachment pipeline as every other composer — this bar used
// to hand-roll its own contenteditable, which is where its base64 image paste
// and its dead link button came from. The toolbar is off ("none"): the action
// row below the surface is this bar's only chrome.
const CAPS = CAPABILITIES.quick;

export default function HqComposerSlot() {
  const auth = useAuth();
  return (
    <Show when={!auth.loading && auth()?.isLocal}>
      <HqComposer />
    </Show>
  );
}

function HqComposer() {
  const { t } = useI18n();
  const auth = useAuth();
  // Same rule as PostComposer: markdown when the channel has the feature on,
  // which is also what turns on RichEditor's live markdown rendering.
  const MIME = untrack(() => isFeatureEnabled("markdown")) ? "text/markdown" : "text/bbcode";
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
      setExpanded(true);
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

  function expandAndFocus() {
    setExpanded(true);
    // RichEditor owns its surface and exposes no ref; the contenteditable is
    // the only focusable thing it renders inside this wrapper.
    requestAnimationFrame(() =>
      bodyEl?.querySelector<HTMLElement>("[contenteditable]")?.focus(),
    );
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
        toast.error("Select at least one connection to allow.");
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
      if (!json.data?.post) { toast.error("Server reported failure."); return; }
      toast.success(t("editor.post_published"));
      resetComposer();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Submission failed.");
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

  return (
    <WidgetShell class="max-w-5xl mx-auto">
    <div class="px-(--ws-px) py-3.5 flex flex-col gap-3" ref={rootEl} data-tour="hq.composer">

      {/* Body area — two lines tall until the text outgrows them */}
      <div ref={wiring.wrapperRef} class="flex gap-2.5 items-start">
        <Show when={auth()?.nick}>
          <Show
            when={viewer()?.avatar}
            fallback={
              <div class="w-9 h-9 rounded-full bg-accent-muted text-accent flex items-center
                          justify-center shrink-0 select-none">
                <MdOutlinePerson class="w-4 h-4" />
              </div>
            }
          >
            <Avatar src={viewer()!.avatar} name={viewer()!.name} size={9} class="select-none" />
          </Show>
        </Show>

        <Show
          when={expanded()}
          fallback={
            <button
              type="button"
              data-tour="hq.composer.placeholder"
              onClick={expandAndFocus}
              // Same padding and line-height as RichEditor's surface (p-3 +
              // prose-sm's 24/14), so the placeholder doesn't jump on expand.
              class="flex-1 text-left bg-transparent text-sm leading-[1.7142857] text-muted p-3
                     focus:outline-none truncate"
            >
              {t("editor.write_placeholder")}
            </button>
          }
        >
          <div ref={(el) => { bodyEl = el; animateIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }); }} class="flex-1 min-w-0">
            <RichEditor
              body={body()}
              onInput={setBody}
              mimetype={MIME}
              capabilities={CAPS}
              tab={tab()}
              onTabChange={setTab}
              onCtrlEnter={() => { if (!wiring.mention.open()) void handleSubmit(); }}
              onPasteFiles={(files) => attach.addUploads(files)}
              onImageAlt={(src, alt) => attach.setAltByUrl(src, alt)}
              placeholder={t("editor.write_placeholder")}
              minHeight="3.5rem"
              maxHeight="480px"
              hideStats
            />
          </div>
        </Show>
      </div>

      {/* Action row — the quick-compose actions, shown only while collapsed:
          once writing, the expand button in the submit row replaces them.
          Scrolls rather than wraps: up to 8 icons overflow a 360px card, and
          wrapping left one orphan icon on a second row. */}
      <Show when={!expanded()}>
        <div class="flex items-center gap-2 overflow-x-auto snap-x">
          <For each={actions()}>
            {(action) => (
              <button
                type="button"
                data-tour={`hq.composer.${action.key}`}
                onClick={action.onClick}
                title={action.label}
                aria-label={action.label}
                class="flex h-9 w-9 shrink-0 snap-start items-center justify-center rounded-full text-accent
                       hover:bg-elevated transition-colors"
              >
                {getNavIcon(action.icon, 17)}
              </button>
            )}
          </For>
        </div>
      </Show>

      {/* ACL + submit row */}
      <Show when={expanded()}>
        <div ref={(el) => animateIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } })} class="flex items-center gap-1 flex-wrap">
          <AclPicker
            dataTour="hq.composer.acl"
            mode={acl.mode()}
            onModeChange={acl.setMode}
            allowEntries={acl.allowEntries()}
            denyEntries={acl.denyEntries()}
            onToggle={acl.toggleEntry}
            onClear={acl.clearEntries}
          />

          <IconButton
            label={t("editor.clear_composer")}
            variant="danger"
            size="sm"
            class="ml-auto"
            onClick={resetComposer}
          >
            <MdOutlineCleaning_services class="w-4 h-4" />
          </IconButton>

          <IconButton label={t("editor.open_full_composer")} size="sm" onClick={() => openFull()}>
            <MdOutlineOpen_in_full class="w-4 h-4" />
          </IconButton>

          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={submitting() || attach.uploading() || !body().trim()}
          >
            {submitting() ? t("editor.posting") : t("editor.post_btn")}
          </Button>
        </div>
      </Show>

      {/* Mention + emoji popups */}
      <MentionEmojiPopups wiring={wiring} />
    </div>
    </WidgetShell>
  );
}
