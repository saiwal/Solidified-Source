import { createSignal, createMemo, Show, onCleanup, createEffect, untrack } from "solid-js";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { fetchCategories } from "@/shared/stream/components/CategoryWidget";
import { fetchSeriesList } from "@/modules/articles/api";
import { createComposerStore } from "../store/createComposerStore";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import RichEditor from "../core/RichEditor";
import { slugify } from "../lib/slugify";
import { CAPABILITIES } from "../types/editor.types";
import { isAuthorable } from "@utsukta/spa-core/lib/mimetypes";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import AclPicker, { aclModeFrom, aclEntryKeys, entryKey } from "../components/AclPicker";
import { useNavViewer } from "@utsukta/spa-core/store/nav-store";
import { useEncrypt } from "../useEncrypt";
import EncryptToggle from "../components/EncryptToggle";
// Lazy: these panels are only ever shown once a user opts into encrypting or
// decrypting, so their code (and the libsodium-wrappers dependency it
// eventually triggers via postCrypto.ts) shouldn't sit in every composer's
// initial bundle.
import { isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { useMentionEmojiWiring } from "../mention/useMentionEmojiWiring";
import MentionEmojiPopups from "../mention/MentionEmojiPopups";
import AttachmentBar from "../attachments/AttachmentBar";
import { createAttachmentStore } from "../attachments/useAttachments";
import { useAttachmentActions } from "../attachments/useAttachmentActions";
import { bbcodeToInsert, patchInsertedAlt, patchInsertedPoster, appendInsert } from "../attachments/insertHelpers";
import { audienceOf, useAclState, useDefaultAclMode } from "../components/useAclState";
import type { AclMode } from "../components/AclPicker";
import { useCategoryTags } from "../components/useCategoryTags";
import CategoryTagsField from "../components/CategoryTagsField";
import SlugField from "../components/SlugField";
import FormatSelect from "../components/FormatSelect";
import SummaryField from "../components/SummaryField";
import LanguageField from "../components/LanguageField";
import SeriesField from "../components/SeriesField";
import { ToggleButton } from "../components/buttons";
import ComposerActionBar from "../components/ComposerActionBar";
import { MdFillComment, MdFillComments_disabled, MdOutlineSchedule, MdOutlineTimer } from "solid-icons/md";
import DateTimePicker, { pickedToUtc } from "../components/DateTimePicker";
import ComposerShell from "../components/ComposerShell";
import OptionalFields from "../components/OptionalFields";
import { underlineFieldClass } from "../lib/fieldStyles";
import { createWysiwygGate } from "../core/wysiwygSafe";
import { Input } from "@ui/Field";
import type { MimeType } from "../types/editor.types";
import RecipientField from "../components/RecipientField";
import type { AclEntry } from "@/modules/network/api";
import type { ArticlePerson } from "@utsukta/spa-core/types/post.types";
import { useCoEdit, b64u } from "@utsukta/spa-core/lib/coedit";

interface Props {
  /** Draft/attachment scope for a new item — set by a `fresh` openComposer. */
  scopeKey?: string;
  profileUid: number;
  nick: string;
  /** Pass existing article data to edit rather than create */
  initial?: {
    uuid: string;
    iid?: number;
    /** The article's mid: names its co-editing room. */
    mid?: string;
    /** The owner's editor list (owner only). */
    editors?: ArticlePerson[];
    /** The owner's editor privacy groups (owner only). */
    editor_groups?: { hash: string; name: string }[];
    title: string;
    summary: string;
    slug: string;
    category: string;
    body: string;
    public_policy?: string;
    allow_cid?: string[];
    allow_gid?: string[];
    deny_cid?: string[];
    deny_gid?: string[];
    lang?: string;
    series?: { name: string; order: number | null } | null;
    mimetype?: string;
  };
  /**
   * Opens the composer in "add translation" mode: a blank article linked to
   * an existing one's translation group. `excludeLangs` keeps the language
   * dropdown from offering a language the group already has.
   */
  translationOf?: { uuid: string; excludeLangs: string[] };
  /**
   * The viewer is one of the article's editors, not its owner: only the
   * title, summary and body are theirs to change (Articles::editorPost), so
   * every other field, the audience, publishing and attachments are hidden.
   * Without `initial` it's a contributor (write_pages) starting a new
   * article, which waits for the owner's approval (contributorCreate).
   */
  coauthor?: boolean;
  onSaved?: () => void;
  /** Close the composer without saving — wired to the left-side Discard button. */
  onCancel?: () => void;
}

export default function ArticleComposer(props: Props) {
  const { t } = useI18n();
  const caps = CAPABILITIES.article;
  const isEditing = () => !!props.initial?.uuid;
  const owner = () => !props.coauthor;

  // Editors the owner names (Articles::setEditors): people, and privacy groups
  // whose current members may all edit. Seeded once from the article.
  const [editors, setEditors] = createSignal<AclEntry[]>(untrack(() => [
    ...(props.initial?.editors ?? []).map((p) => ({
      type: "c" as const, name: p.name, nick: "", id: p.hash, xid: p.hash, link: p.address || p.url, photo: p.photo,
    })),
    ...(props.initial?.editor_groups ?? []).map((g) => ({
      type: "g" as const, name: g.name, nick: "", id: g.hash, xid: g.hash, link: "",
    })),
  ]));

  // Live co-editing of an existing article: the owner and its editors share a
  // draft (Handlers/Live docAccess); without the live layer this is null.
  const collab = useCoEdit(() => (props.initial?.mid ? `doc:article:${b64u(props.initial.mid)}` : null));

  // ── Scope (shared by both stores for matching IDB keys) ─────────────────────
  const scope = untrack(() => props.initial?.uuid
    ? `article:edit:${props.initial.uuid}`
    : (props.scopeKey ?? "article:new"));

  // ── Attachment store ─────────────────────────────────────────────────────────
  const attach = untrack(() => createAttachmentStore(props.nick, scope));
  // Owned here so the editor toolbar and the attachment bar drive the same
  // upload/browse/camera flows (the buttons live in the toolbar now).
  const attachActions = useAttachmentActions(() => attach, () => props.nick, () => "both");

  // ── ACL state — initialize from the existing article's ACL when editing ─────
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

  // Seeds (resync below follows /spa/nav landing later).
  const seed = untrack(() => ({ mode: initialAclMode(), ...initialEntries() }));
  const acl = useAclState({
    mode: seed.mode,
    allowEntries: seed.allow,
    denyEntries: seed.deny,
    // /spa/nav may not have answered yet; re-derive once the viewer's hash
    // lands, unless the user has already touched the picker.
    resync: () => selfHash()?.hash
      ? { mode: initialAclMode(), allowEntries: initialEntries().allow, denyEntries: initialEntries().deny }
      : undefined,
  });

  // ── Language + series — local to this composer (articles-only fields,
  // not part of the generic createComposerStore shared with other post types) ──
  const [lang, setLang] = createSignal(untrack(() => props.initial?.lang ?? ""));
  const [series, setSeries] = createSignal(untrack(() => props.initial?.series?.name ?? ""));
  const [seriesOrder, setSeriesOrder] =
    createSignal<number | null>(untrack(() => props.initial?.series?.order ?? null));

  // ── Series suggestions — existing series names for this channel ─────────────
  const [existingSeries] = createQueryResource("composer-series", () => props.nick, fetchSeriesList);
  const [seriesActiveSuggestion, setSeriesActiveSuggestion] = createSignal(-1);

  // ── Publishing controls (create only, same as PostComposer) ────────────────
  // Both DateTimePickers speak "" or local "YYYY-MM-DDTHH:mm".
  const [expiry, setExpiry]       = createSignal("");
  const [publishAt, setPublishAt] = createSignal("");
  const [noComment, setNoComment] = createSignal(false);
  const seriesSuggestions = createMemo<string[]>(() => {
    const q = series().trim().toLowerCase();
    const names = (existingSeries() ?? []).map((s) => s.name);
    if (!q) return names.slice(0, 8);
    return names
      .filter((n) => n.toLowerCase().startsWith(q) && n.toLowerCase() !== q)
      .slice(0, 8);
  });
  function onSeriesNameInput(v: string) {
    setSeries(v);
    setSeriesActiveSuggestion(-1);
  }
  function selectSeriesSuggestion(name: string) {
    setSeries(name);
    setSeriesActiveSuggestion(-1);
  }
  function onSeriesKeyDown(e: KeyboardEvent) {
    const items = seriesSuggestions();
    if (!items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSeriesActiveSuggestion((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSeriesActiveSuggestion((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter") {
      const idx = seriesActiveSuggestion();
      if (idx >= 0 && items[idx]) {
        e.preventDefault();
        selectSeriesSuggestion(items[idx]);
      }
    } else if (e.key === "Escape") {
      setSeriesActiveSuggestion(-1);
    }
  }

  // ── Composer store ────────────────────────────────────────────────────────────
  // Append [attachment]hash,0[/attachment] BBCode for non-image files.
  // Item.php scans the body for these tags and builds native Hubzilla attachments.
  function withFileAttachments(body: string): string {
    const tags = attach.attachments()
      .filter((a) => a.status === "ready" && !a.isImage && (a.hash || a.resourceId))
      .map((a) => `[attachment]${a.hash ?? a.resourceId},0[/attachment]`)
      .join("\n");
    return tags ? `${body}\n${tags}` : body;
  }

  // Raw contact_allow/group_allow/contact_deny/group_deny arrays + public_policy,
  // matching what Articles.php::resolveAcl() expects.
  function aclPayload(): Record<string, unknown> {
    const mode = acl.mode();
    if (mode === "public") {
      return { contact_allow: [], group_allow: [], contact_deny: [], group_deny: [], public_policy: "" };
    }
    if (mode === "connections") {
      return { contact_allow: [], group_allow: [], contact_deny: [], group_deny: [], public_policy: "contacts" };
    }
    if (mode === "me") {
      return { scope: "private" };
    }
    if (acl.allowEntries().size === 0)
      throw new Error(t("editor.acl_custom_requires_allow"));
    const cAllow: string[] = [];
    const gAllow: string[] = [];
    const cDeny: string[]  = [];
    const gDeny: string[]  = [];
    for (const key of acl.allowEntries()) {
      const [type, ...rest] = key.split(":");
      if (type === "c") cAllow.push(rest.join(":"));
      if (type === "g") gAllow.push(rest.join(":"));
    }
    for (const key of acl.denyEntries()) {
      const [type, ...rest] = key.split(":");
      if (type === "c") cDeny.push(rest.join(":"));
      if (type === "g") gDeny.push(rest.join(":"));
    }
    return { contact_allow: cAllow, group_allow: gAllow, contact_deny: cDeny, group_deny: gDeny, public_policy: "" };
  }

  const store = createComposerStore(async (body, meta) => {
    const res = await apiFetch(`/spa/articles/${props.nick}`, {
      method: "POST",
      body: JSON.stringify(props.coauthor ? {
        post_id: props.initial?.iid,
        title:   meta.title   ?? "",
        summary: meta.summary ?? "",
        body,
        // Read only on a contributor's create; an edit keeps the article's own.
        mimetype: meta.mimetype ?? "text/bbcode",
      } : {
        editors:  editors().filter((e) => e.type === "c").map((e) => e.xid),
        editor_groups: editors().filter((e) => e.type === "g").map((e) => e.xid),
        post_id:  isEditing() ? props.initial!.iid : undefined,
        body:     withFileAttachments(body),
        title:    meta.title    ?? "",
        summary:  meta.summary  ?? "",
        slug:     meta.slug || (owner() && !isEditing() ? slugify(meta.title ?? "") : ""),
        category: meta.category ?? "",
        mimetype: meta.mimetype ?? "text/bbcode",
        lang:     lang(),
        series:   series(),
        // Left empty: the server puts it at the end of the series.
        series_order: series() ? (seriesOrder() ?? undefined) : undefined,
        translation_of: (!isEditing() && props.translationOf) ? props.translationOf.uuid : undefined,
        // Create-only. `undefined` drops out of JSON.stringify, so an
        // immediate publish sends no `created` key at all.
        expire:    !isEditing() && expiry()    ? pickedToUtc(expiry())    : undefined,
        created:   !isEditing() && publishAt() ? pickedToUtc(publishAt()) : undefined,
        nocomment: !isEditing() && noComment() ? 1           : undefined,
        ...aclPayload(),
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new Error(err?.error?.message ?? err?.error ?? t("ui.err_save"));
    }

    attach.clear();
    if (props.coauthor && !isEditing()) toast.success(t("articles.submitted"));
    props.onSaved?.();
  }, scope, untrack(() => ({
    // Seed from initial if editing. Without the mimetype the toolbar (and the
    // WYSIWYG probe) read text/bbcode on every edit, so reopening a markdown
    // article spelled its buttons in bbcode.
    ...(props.initial && {
      initialTitle: props.initial.title,
      initialSummary: props.initial.summary,
      initialSlug: props.initial.slug,
      initialCategory: props.initial.category,
      seedBody: props.initial.body,
      initialMimetype: isAuthorable(props.initial.mimetype ?? "") ? (props.initial.mimetype as MimeType) : undefined,
    }),
    // Autosaved every 5s of quiet — the manual "Save as draft" button is gone.
    audience: () => (props.coauthor && props.initial ? { item: props.initial.uuid } : audienceOf(acl)),
    autosaveExtra: () => buildDraftExtra(),
  })));

  const enc = useEncrypt(() => store.body(), store.setBody);

  // ── Category tags ──────────────────────────────────────────────────────────
  const [existingCategories] = createQueryResource(
    "composer-categories",
    () => ({ channelNick: props.nick, type: "articles" as const }),
    fetchCategories,
  );
  const categoryTags = useCategoryTags(
    store.category,
    store.setCategory,
    () => (existingCategories() ?? []).map((c) => c.name),
  );

  // ── Draft extra — lang, series, and ACL, which createComposerStore
  // doesn't know about ──
  function buildDraftExtra(): Record<string, unknown> {
    const mode = acl.mode();
    const extra: Record<string, unknown> = {
      aclMode: mode, lang: lang(), series: series(), seriesOrder: seriesOrder(),
      expiry: expiry(), publishAt: publishAt(), noComment: noComment(),
    };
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
    if (typeof extra.lang === "string") setLang(extra.lang);
    if (typeof extra.series === "string") setSeries(extra.series);
    if (typeof extra.seriesOrder === "number") setSeriesOrder(extra.seriesOrder);
    if (typeof extra.expiry === "string") setExpiry(extra.expiry);
    if (typeof extra.publishAt === "string") setPublishAt(extra.publishAt);
    if (typeof extra.noComment === "boolean") setNoComment(extra.noComment);
  });

  // ── Mention + emoji autocomplete ─────────────────────────────────────────────
  const wiring = useMentionEmojiWiring({
    body: store.body,
    setBody: store.setBody,
    mimetype: store.mimetype,
    tags: { channelNick: () => props.nick, type: () => "articles" },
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
      class="p-3"
      head={
        <>
          <Input
            class="hz-composer-title w-full font-bold"
            type="text"
            placeholder={t("editor.article_title_placeholder")}
            value={store.title()}
            onInput={(e) => onTitleChange(e.currentTarget.value)}
          />
          <Show when={caps.slug && owner()}>
            <SlugField value={store.slug} onInput={store.setSlug} title={store.title} current={props.initial?.uuid} prefix={`/articles/${props.nick}/`} />
          </Show>
        </>
      }
      aside={
        <OptionalFields
          leading={
            <>
              {/* Content format — core's mimetype_select() */}
              <Show when={caps.format && owner()}>
                <FormatSelect value={store.mimetype} onChange={store.setMimetype} body={store.body} chip />
              </Show>
              {/* Language — required, so always on the row */}
              <Show when={owner()}>
                <LanguageField value={lang} onInput={setLang} exclude={props.translationOf?.excludeLangs} chip />
              </Show>
            </>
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
            ...(owner() ? [{
              id: "editors",
              label: t("editor.editors_label"),
              filled: () => editors().length > 0,
              summary: () => editors().map((e) => e.name).join(", "),
              render: () => (
                <RecipientField
                  entries={editors}
                  onAdd={(e) => setEditors((l) => [...l, e])}
                  onRemove={(e) => setEditors((l) => l.filter((x) => entryKey(x) !== entryKey(e)))}
                  label={t("editor.editors_label")}
                  placeholder={t("editor.editors_placeholder")}
                  searchType="c"
                  withGroups
                />
              ),
            }, {
              id: "series",
              label: t("editor.series_label"),
              filled: () => !!series().trim(),
              summary: () => series().trim() + (seriesOrder() ? ` #${seriesOrder()}` : ""),
              render: () => (
                <SeriesField
                  name={series}
                  onNameInput={onSeriesNameInput}
                  order={seriesOrder}
                  onOrderInput={setSeriesOrder}
                  onKeyDown={onSeriesKeyDown}
                  suggestions={seriesSuggestions}
                  activeSuggestion={seriesActiveSuggestion}
                  onSelectSuggestion={selectSeriesSuggestion}
                  hideLabel
                />
              ),
            }] : []),
            ...(caps.category && owner() ? [{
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
                    if (categoryTags.pendingCategory().trim()) {
                      categoryTags.addCategoryTag(categoryTags.pendingCategory());
                    }
                  }}
                  suggestions={categoryTags.suggestions}
                  activeSuggestion={categoryTags.activeSuggestion}
                  onSelectSuggestion={categoryTags.addCategoryTag}
                  placeholder={t("editor.category_field_placeholder")}
                  showLabel
                  hideLabel
                />
              ),
            }] : []),
          ]}
        />
      }
      editor={
        <div ref={wiring.wrapperRef} class="flex-1 min-h-0 flex flex-col">
          <RichEditor
            collab={collab}
            attach={owner() ? attachActions : undefined}
            onImageAlt={(src, alt) => attach.setAltByUrl(src, alt)}
            body={store.body()}
            wysiwygGate={wysiwygGate}
            onInput={store.setBody}
            capabilities={caps}
            tab={store.tab()}
            onTabChange={store.setTab}
            mimetype={store.mimetype()}
            lang={lang()}
            placeholder={t("editor.start_writing")}
            minHeight="150px"
            fill
          />
          <Show when={owner()}>
          <AttachmentBar
            actions={attachActions}
            store={attach}
            nick={props.nick}
            accept="both"
            onInsert={(bbcode) => {
              store.setBody(appendInsert(store.body(), bbcodeToInsert(bbcode, store.mimetype(), false)));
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


          <MentionEmojiPopups wiring={wiring} />

          {/* Drafts panel */}
        </>
      }
      actions={
        <ComposerActionBar
          leading={
            <>
            <Show when={caps.aclPicker && owner()}>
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
            {/* Expiry — gated behind Settings → Features → Content Expiration */}
            <Show when={isFeatureEnabled("content_expire") && !isEditing()}>
              <DateTimePicker
                value={expiry()}
                onChange={setExpiry}
                min={() => new Date()}
                icon={<MdOutlineTimer size={14} />}
                title={t("editor.expire_at")}
                placeholder={t("editor.expire_at")}
              />
            </Show>

            {/* Delayed publish — gated behind Settings → Features → Delayed Posting */}
            <Show when={isFeatureEnabled("delayed_posting") && !isEditing()}>
              <DateTimePicker
                value={publishAt()}
                onChange={setPublishAt}
                min={() => new Date()}
                icon={<MdOutlineSchedule size={14} />}
                title={t("editor.publish_at")}
                placeholder={t("editor.publish_at")}
              />
            </Show>

            {/* Disable comments — gated behind Settings → Features → Disable Comments */}
            <Show when={isFeatureEnabled("disable_comments") && !isEditing()}>
              <ToggleButton
                active={noComment()}
                onClick={() => setNoComment((v) => !v)}
                title={t("editor.nocomment_toggle")}
                label={t(noComment() ? "editor.nocomment_short" : "editor.comments_short")}
              >
                {noComment() ? <MdFillComments_disabled class="w-3.5 h-3.5 shrink-0" /> : <MdFillComment class="w-3.5 h-3.5 shrink-0" />}
              </ToggleButton>
            </Show>

            <Show when={isFeatureEnabled("content_encrypt") && owner()}>
              <EncryptToggle enc={enc} body={store.body} />
            </Show>
            </>
          }
          onCancel={() => props.onCancel?.()}
          cancelLabel={isEditing() ? t("editor.cancel_btn") : t("editor.discard")}
          onClear={() => {
            store.reset();
            attach.clear();
            acl.reset();
            categoryTags.setPendingCategory("");
            enc.reset();
          }}
          submitDisabled={
            store.submitting() ||
            attach.uploading() ||
            !store.body().trim() ||
            !store.title().trim() ||
            (owner() && !lang())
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
