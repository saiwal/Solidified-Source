import { Show, onCleanup, createSignal, For, createEffect, onSettled, untrack } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useTemplates, loadTemplates, createTemplate, templateChrome } from "@utsukta/spa-core/store/widget-templates";
import { queryClient } from "@utsukta/spa-core/lib/query-client";
import TemplateNameForm from "@/shared/views/TemplateNameForm";
import { setCurrentPageTemplateId } from "@/modules/webpages/store";
import { editingWidgets, setEditingWidgets } from "@utsukta/spa-core/store/widget-layout";
import { MdFillAdd, MdOutlineEdit, MdFillCheck } from "solid-icons/md";
import { createComposerStore, resumeEdit } from "../store/createComposerStore";
import RichEditor from "../core/RichEditor";
import { slugify } from "../lib/slugify";
import { CAPABILITIES } from "../types/editor.types";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useEncrypt } from "../useEncrypt";
import EncryptToggle from "../components/EncryptToggle";
// Lazy: these panels are only ever shown once a user opts into encrypting or
// decrypting, so their code (and the libsodium-wrappers dependency it
// eventually triggers via postCrypto.ts) shouldn't sit in every composer's
// initial bundle.
import { isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import AttachmentBar from "../attachments/AttachmentBar";
import ComposerShell from "../components/ComposerShell";
import OptionalFields from "../components/OptionalFields";
import { zenMode } from "@utsukta/spa-core/store/zen";
import { createAttachmentStore } from "../attachments/useAttachments";
import { useAttachmentActions } from "../attachments/useAttachmentActions";
import { bbcodeToInsert, patchInsertedAlt, patchInsertedPoster, appendInsert } from "../attachments/insertHelpers";
import AclPicker, { aclModeFrom, aclEntryKeys, type AclMode } from "../components/AclPicker";
import { useNavViewer } from "@utsukta/spa-core/store/nav-store";
import { audienceOf, useAclState, splitAclEntries, useDefaultAclMode } from "../components/useAclState";
import { useMentionEmojiWiring } from "../mention/useMentionEmojiWiring";
import MentionEmojiPopups from "../mention/MentionEmojiPopups";
import SlugField from "../components/SlugField";
import FormatSelect from "../components/FormatSelect";
import { isAuthorable } from "@utsukta/spa-core/lib/mimetypes";
import type { MimeType } from "../types/editor.types";
import { createWysiwygGate } from "../core/wysiwygSafe";
import { pageMimetype } from "@utsukta/spa-core/store/auth-store";
import SummaryField from "../components/SummaryField";
import ComposerActionBar from "../components/ComposerActionBar";
import { underlineFieldClass } from "../lib/fieldStyles";
import { Button, IconButton } from "@ui/Button";
import { Input, Select } from "@ui/Field";
import { Toggle } from "@ui/Toggle";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { fetchCategories } from "@/shared/stream/components/CategoryWidget";
import { useCategoryTags } from "../components/useCategoryTags";
import CategoryTagsField from "../components/CategoryTagsField";

interface Props {
  profileUid: number;
  nick: string;
  initial?: {
    uuid: string;
    mid: string;
    title: string;
    summary: string;
    slug: string;
    body: string;
    mimetype: string;
    item_private?: number;
    public_policy?: string;
    allow_cid?: string[];
    allow_gid?: string[];
    deny_cid?: string[];
    deny_gid?: string[];
    layout_template?: string | null;
    category?: string;
    comments?: boolean;
  };
  onSaved?: () => void;
  onCancel?: () => void;
}

export default function WebpageComposer(props: Props) {
  const { t } = useI18n();
  const caps = CAPABILITIES.webpage;
  const isEditing = () => !!props.initial?.uuid;
  const scope = untrack(() => props.initial?.uuid
    ? `webpage:edit:${props.initial.uuid}`
    : "webpage:new");

  const attach = untrack(() => createAttachmentStore(props.nick, scope));
  // Owned here so the editor toolbar and the attachment bar drive the same
  // upload/browse/camera flows (the buttons live in the toolbar now).
  const attachActions = useAttachmentActions(() => attach, () => props.nick, () => "both");

  // ── ACL state — initialize from existing page data when editing ──────────────
  // "Only me" is stored as allow_cid = [the owner's own hash], so recovering it
  // needs the viewer's hash; without it the mode falls back to "custom".
  const selfHash = useNavViewer();
  // New items start on the channel's own default audience, like classic.
  const defaultAclMode = useDefaultAclMode();
  const initialAclMode = (): AclMode =>
    props.initial ? aclModeFrom(props.initial, selfHash()?.hash) : defaultAclMode();
  // Entries are only meaningful for "custom" — seeding them for "me" would
  // leave the owner's own hash sitting in the picker as an unresolvable chip.
  const initialEntries = () =>
    aclEntryKeys(props.initial ?? {}, initialAclMode());

  const acl = useAclState({
    mode: initialAclMode(),
    allowEntries: initialEntries().allow,
    denyEntries: initialEntries().deny,
    // /spa/nav may not have answered yet; re-derive once the viewer's hash
    // lands, unless the user has already touched the picker.
    resync: () => selfHash()?.hash
      ? { mode: initialAclMode(), allowEntries: initialEntries().allow, denyEntries: initialEntries().deny }
      : undefined,
  });

  // ── Page layout template assignment — pick one, or create a new one inline.
  // While this composer is mounted, it drives the app shell's own
  // currentPageTemplateId (same signal PageView.tsx sets while viewing the
  // live page) — so Layout.tsx's real header/contentTop/right/footer slots
  // immediately reflect whichever template is selected, live, using the
  // exact same rendering AND edit-mode pencil as viewing the actual page.
  // No separate preview UI: the real regions, in their real positions, are
  // the preview, and are directly editable at the same time as the page
  // content — cleared on unmount so navigating away doesn't leak scoping.
  const templates = useTemplates();
  onSettled(() => { void loadTemplates(); });
  const [layoutTemplate, setLayoutTemplate] = createSignal(untrack(() => props.initial?.layout_template ?? ""));
  createEffect(() => layoutTemplate() || null, (id) => { setCurrentPageTemplateId(id); });
  onCleanup(() => setCurrentPageTemplateId(null));
  const templateList = () => Object.entries(templates()?.templates ?? {});
  // A native <select>'s `value` only "sticks" once a matching <option> exists
  // in the DOM, and templateList() can still be empty/stale on first paint.
  // Declaratively binding `value={}` to a derived value doesn't reliably fix
  // this: if the derived output happens to equal what it was last time (e.g.
  // a createMemo whose computed string didn't change), Solid's equality
  // check skips re-running the DOM-setting effect even though the <option>
  // list just changed underneath it — so the select can stay stuck on the
  // first option ("Page default") forever. Set it imperatively instead, in a
  // plain effect (no memoization to skip a "same value" update) that fires
  // on every relevant change and force-syncs the DOM element directly.
  let selectRef: HTMLSelectElement | undefined;
  // templateList tracked too — re-sync once the matching <option> exists
  createEffect(() => [templateList(), layoutTemplate()] as const, ([, val]) => {
    if (selectRef && selectRef.value !== val) selectRef.value = val;
  });
  const [creatingTemplate, setCreatingTemplate] = createSignal(false);
  const [justCreatedTemplate, setJustCreatedTemplate] = createSignal(false);

  // Off unless the page asks for a discussion below it.
  const [comments, setComments] = createSignal(untrack(() => props.initial?.comments ?? false));

  function aclJson(): Record<string, unknown> {
    const mode = acl.mode();
    if (mode === "public")      return { scope: "public" };
    if (mode === "connections") return { scope: "connections" };
    if (mode === "me")          return { scope: "private" };

    const { contactIds: allow_cid, groupIds: allow_gid } = splitAclEntries(acl.allowEntries());
    const { contactIds: deny_cid, groupIds: deny_gid } = splitAclEntries(acl.denyEntries());
    return { scope: "custom", allow_cid, allow_gid, deny_cid, deny_gid };
  }

  function withFileAttachments(body: string): string {
    const tags = attach.attachments()
      .filter((a) => a.status === "ready" && !a.isImage && (a.hash || a.resourceId))
      .map((a) => `[attachment]${a.hash ?? a.resourceId},0[/attachment]`)
      .join("\n");
    return tags ? `${body}\n${tags}` : body;
  }

  const store = createComposerStore(async (body, meta) => {
    // One request for both: an update is a create plus the target's uuid.
    const res = await apiFetch("/spa/webpages", {
      method: "POST",
      body: JSON.stringify({
        action:    isEditing() ? "update" : "create",
        nick:      props.nick,
        uuid:      props.initial?.uuid,
        title:     meta.title    ?? "",
        summary:   meta.summary  ?? "",
        body:      withFileAttachments(body),
        mimetype:  meta.mimetype ?? "text/bbcode",
        pagetitle: meta.slug || (!isEditing() ? slugify(meta.title ?? "") : ""),
        layout_template: layoutTemplate() || null,
        category:  meta.category ?? "",
        comments:  comments(),
        ...aclJson(),
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new Error(err?.error?.message ?? err?.error ?? t("ui.err_save"));
    }

    // PageView's createQueryResource("webpage", ...) caches by [nick, pagelink]
    // for 60s (see query-client.ts) — without invalidating, viewing the page
    // right after a save (e.g. after changing its layout_template) can still
    // serve the pre-edit cached response. Partial key match invalidates every
    // cached webpage regardless of pagelink/nick.
    void queryClient.invalidateQueries({ queryKey: ["webpage"] });

    attach.clear();
    props.onSaved?.();
  }, scope, untrack(() => ({
    audience: () => audienceOf(acl),
    initialBody: props.initial?.body,
    // Editing: the stored title/slug/format. New: the channel's default
    // format, the same pconfig core reads for its own composer
    // (system/page_mimetype — Webpages.php:134). isAuthorable, not a cast: an
    // application/x-php page would otherwise land in a MimeType signal
    // FormatSelect has no <option> for.
    initialTitle: props.initial?.title,
    initialSummary: props.initial?.summary,
    initialCategory: props.initial?.category,
    initialSlug: props.initial ? props.initial.slug : undefined,
    initialMimetype: (() => {
      const m = props.initial ? props.initial.mimetype ?? "" : pageMimetype();
      return isAuthorable(m) ? (m as MimeType) : undefined;
    })(),
    mergeDraft: resumeEdit, // only reached when editing (initial.body set)
    // Autosaved every 5s of quiet — the manual "Save as draft" button is gone.
    autosaveExtra: () => buildDraftExtra(),
  })));


  // ── Draft extra — layout template + ACL, which createComposerStore
  // doesn't know about ──
  function buildDraftExtra(): Record<string, unknown> {
    const mode = acl.mode();
    const extra: Record<string, unknown> = { aclMode: mode, layoutTemplate: layoutTemplate(), comments: comments() };
    if (mode === "custom") {
      extra.allow = [...acl.allowEntries()];
      extra.deny = [...acl.denyEntries()];
    }
    return extra;
  }

  createEffect(() => store.restoredExtra(), (extra) => {
    if (!extra) return;
    if (typeof extra.aclMode === "string") acl.setMode(extra.aclMode as AclMode);
    if (Array.isArray(extra.allow)) acl.setAllowEntries(new Set(extra.allow as string[]));
    if (Array.isArray(extra.deny)) acl.setDenyEntries(new Set(extra.deny as string[]));
    if (typeof extra.layoutTemplate === "string") setLayoutTemplate(extra.layoutTemplate);
    if (typeof extra.comments === "boolean") setComments(extra.comments);
  });

  const enc = useEncrypt(() => store.body(), store.setBody);

  const [existingCategories] = createQueryResource(
    "composer-categories",
    () => ({ channelNick: props.nick, type: "webpages" as const }),
    fetchCategories,
  );
  const categoryTags = useCategoryTags(
    store.category,
    store.setCategory,
    () => (existingCategories() ?? []).map((c) => c.name),
  );


  // ── Mention + emoji autocomplete ─────────────────────────────────────────────
  const wiring = useMentionEmojiWiring({
    body: store.body,
    setBody: store.setBody,
    mimetype: store.mimetype,
  });

  window.addEventListener("keydown", wiring.onKeyDown);
  onCleanup(() => window.removeEventListener("keydown", wiring.onKeyDown));

  // The slug stays empty as you type; a new item is saved under the one
  // SlugField previews from the title, unless you set your own.
  const onTitleChange = (v: string) => store.setTitle(v);

  // This body is stored in the format it was typed in, so the Write tab is
  // offered only while the round trip leaves it byte-identical (wysiwygSafe.ts).
  const wysiwygGate = createWysiwygGate(store.body, store.mimetype, caps.nonBbcodeWysiwyg);

  return (
    <ComposerShell
      head={
        <>
          <Input
            class="hz-composer-title w-full font-bold"
            type="text"
            placeholder={t("webpages.title_placeholder")}
            value={store.title()}
            onInput={(e) => onTitleChange(e.currentTarget.value)}
          />
          <Show when={caps.slug}>
            <SlugField value={store.slug} onInput={store.setSlug} title={store.title} current={props.initial?.uuid} prefix={`/page/${props.nick}/`} />
          </Show>
        </>
      }
      aside={
        <OptionalFields
          leading={
            <Show when={caps.format}>
              <FormatSelect value={store.mimetype} onChange={store.setMimetype} body={store.body} chip />
            </Show>
          }
          fields={[
            ...(caps.summary ? [{
              id: "summary",
              label: t("editor.summary_label"),
              filled: () => !!store.summary().trim(),
              summary: () => store.summary().trim(),
              render: () => (
                <SummaryField
                  value={store.summary}
                  onInput={store.setSummary}
                  placeholder={t("editor.article_summary_placeholder")}
                  class={`w-full px-0 py-1.5 text-sm text-txt placeholder:text-muted resize-none ${underlineFieldClass}`}
                />
              ),
            }] : []),
            {
              id: "categories",
              label: t("editor.categories_label"),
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
                    if (categoryTags.pendingCategory().trim()) categoryTags.addCategoryTag(categoryTags.pendingCategory());
                  }}
                  suggestions={categoryTags.suggestions}
                  activeSuggestion={categoryTags.activeSuggestion}
                  onSelectSuggestion={categoryTags.addCategoryTag}
                  placeholder={t("editor.category_field_placeholder")}
                  showLabel
                  hideLabel
                />
              ),
            },
            {
              id: "comments",
              label: t("webpages.comments_label"),
              filled: comments,
              render: () => (
                <Toggle label={t("webpages.comments_allow")} checked={comments()} onChange={(on) => { setComments(on); }} />
              ),
            },
            {
              // Page layout template — choose, or create a new one inline
              id: "layout",
              label: t("webpages.layout_template_label"),
              filled: () => !!layoutTemplate(),
              summary: () => templateList().find(([id]) => id === layoutTemplate())?.[1].name ?? "",
              render: () => (
                  <div class="space-y-2">
                    <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <Select size="sm" ref={selectRef} aria-label={t("webpages.layout_template_label")} onChange={(e) => {
                          setLayoutTemplate(e.currentTarget.value);
                          setJustCreatedTemplate(false);
                        }}>
                        <option value="">{t("webpages.layout_template_default")}</option>
                        <For each={templateList()}>
                          {([id, tpl]) => <option value={id}>{tpl.name}</option>}
                        </For>
                      </Select>

                      <Button variant="ghost" size="sm" onClick={() => setCreatingTemplate((o) => !o)}>
                        <MdFillAdd size={12} />
                        {t("webpages.new_template")}
                      </Button>

                      {/* Same pencil/checkmark toggle as Layout.tsx's sidebar header and
                          LayoutTemplatesView.tsx's per-row button — one-click access to
                          editing this page's real regions without hunting for the
                          sidebar pencil separately. */}
                      <IconButton
                        label={editingWidgets() ? t("widgets.done_editing") : t("widgets.edit_layout")}
                        size="sm"
                        pressed={editingWidgets()}
                        onClick={() => setEditingWidgets(!editingWidgets())}
                      >
                        <Show when={editingWidgets()} fallback={<MdOutlineEdit size={14} />}>
                          <MdFillCheck size={14} />
                        </Show>
                      </IconButton>
                    </div>

                    <Show when={layoutTemplate() && templateChrome(layoutTemplate()) === "zen"}>
                      <p class="text-xs text-warning-txt">{t("webpages.zen_chrome_notice")}</p>
                    </Show>

                    <Show when={creatingTemplate()}>
                      <TemplateNameForm
                        onCancel={() => setCreatingTemplate(false)}
                        onSubmit={async (name) => {
                          const id = await createTemplate(name);
                          setCreatingTemplate(false);
                          if (id) {
                            setLayoutTemplate(id);
                            setJustCreatedTemplate(true);
                          }
                        }}
                      />
                    </Show>

                    <Show when={justCreatedTemplate()}>
                      <p class="text-xs text-muted">{t("webpages.template_created_hint")}</p>
                    </Show>
                  </div>
              ),
            },
          ]}
        />
      }
      editor={
        <>
          <div ref={wiring.wrapperRef} class="flex flex-col flex-1 min-h-0">
            <RichEditor
            attach={attachActions}
              onImageAlt={(src, alt) => attach.setAltByUrl(src, alt)}
              body={store.body()}
              wysiwygGate={wysiwygGate}
              onInput={store.setBody}
              capabilities={caps}
              tab={store.tab()}
              onTabChange={store.setTab}
              mimetype={store.mimetype()}
              placeholder={t("editor.start_writing")}
              minHeight={zenMode() ? "0px" : "60vh"}
              fill={zenMode()}
            />
            <AttachmentBar
            actions={attachActions}
              store={attach}
              nick={props.nick}
              accept="files"
              onInsert={(bbcode) => {
                store.setBody(appendInsert(store.body(), bbcodeToInsert(bbcode, store.mimetype(), false)));
              }}
              onAltChange={(att) => {
                store.setBody(patchInsertedAlt(store.body(), att));
              }}
              onPosterChange={(att) => store.setBody(patchInsertedPoster(store.body(), att))}
            />
          </div>
        </>
      }
      panels={
        <>
          <MentionEmojiPopups wiring={wiring} />



          {/* Drafts panel */}
        </>
      }
      actions={
        <ComposerActionBar
          leading={
            <>
          <Show when={caps.aclPicker}>
            <AclPicker
              mode={acl.mode()}
              onModeChange={acl.setMode}
              allowEntries={acl.allowEntries()}
              denyEntries={acl.denyEntries()}
              onToggle={acl.toggleEntry}
              onClear={acl.clearEntries}
            />
          </Show>
            </>
          }
          menu={
            <>
          <Show when={isFeatureEnabled("content_encrypt")}>
            <EncryptToggle enc={enc} body={store.body} />
          </Show>
            </>
          }
          onCancel={() => {
            store.reset();
            attach.clear();
            acl.reset();
            enc.reset();
            props.onCancel?.();
          }}
          cancelLabel={isEditing() ? t("editor.cancel_btn") : t("editor.discard")}
          onClear={() => {
            store.reset();
            attach.clear();
            acl.reset();
            enc.reset();
          }}
          submitDisabled={
            store.submitting() || attach.uploading() || !store.body().trim() || !store.title().trim()
          }
          onSubmit={() => void store.submit()}
          submitLabel={
            store.submitting()
              ? t("editor.saving")
              : isEditing()
                ? t("editor.save_changes")
                : t("editor.publish_btn")
          }
        />
      }
    />
  );
}
