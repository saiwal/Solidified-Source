import { truncateError } from "@utsukta/spa-core/lib/fetch";
import { createSignal, onCleanup, useContext, createEffect, untrack } from "solid-js";
import { toast } from "@utsukta/spa-core/store/toast";
import { storageGet, storageSet, storageDel, storageKeys } from "@utsukta/spa-core/lib/storage";
import { channelKey } from "@utsukta/spa-core/store/auth-store";
import { saveServerDraft, deleteServerDraft } from "../api/drafts";
import { isEncryptedBody } from "@utsukta/spa-core/lib/postCrypto";
import { ComposerFrameContext, composerEntries, isFreshScope } from "@/shared/views/modal-host";
import { guardEmbeds, type Audience } from "../insert/embedGuard";
import type { MimeType, ComposerMeta } from "../types/editor.types";
import { translate } from "@utsukta/spa-core/i18n";

export type SubmitFn = (body: string, meta: ComposerMeta) => Promise<void>;

/**
 * Bumped to Date.now() whenever a draft reaches the server, so the composer
 * chrome can say so — the autosave is silent otherwise and a writer has no way
 * to know their work is safe.
 *
 * Module-level rather than per-store because the indicator lives in
 * ComposerModal's header, which knows nothing about the store inside it.
 * ponytail: global signal — with two composers docked side by side a save in
 * one flashes the badge in both; make it a per-scope map if that ever matters.
 */
export const [draftSavedAt, setDraftSavedAt] = createSignal(0);
/** Draft saves in flight — the header shows "Saving draft…" while > 0. */
export const [draftSaving, setDraftSaving] = createSignal(0);

export type ComposerStore = ReturnType<typeof createComposerStore>;

export type SavedDraft = {
  id: string;
  serverMid?: string;
  created: number;
  updated: number;
  preview: string;
  body: string;
  title: string;
  summary: string;
  slug: string;
  category: string;
  mimetype: MimeType;
  /** Composer-specific fields the shared store doesn't know about (ACL,
   *  poll, layout template, article lang/series, wiki commit message, …).
   *  Opaque here — each composer packs/unpacks its own shape. */
  extra?: Record<string, unknown> | null;
};

/**
 * Factory — call once per composer *instance* (inside the component body),
 * never at module level unless the composer is a true singleton.
 *
 * `scope` is used as the IDB draft key, so make it unique:
 *   "hq:post", "article:new", "comment:<parentMid>"
 *
 * When `options.initialBody` is provided the IDB draft will NOT override it.
 */
type LocalDraft = {
  body: string;
  title: string;
  summary: string;
  slug: string;
  category: string;
  mimetype: MimeType;
  /** The initialBody this snapshot was typed on top of — see resumeEdit. */
  seed?: string;
};

/**
 * mergeDraft for edit mode: an unfinished edit comes back only while the
 * stored item is still what it was typed over. Edited elsewhere since, the
 * stored body wins — a stale snapshot must not silently revert it.
 */
export const resumeEdit = (draft: string, initial: string, draftSeed?: string) =>
  draftSeed === initial ? draft : initial;

export function createComposerStore(
  submitFn: SubmitFn,
  scope: string,
  options?: {
    initialBody?: string;
    /** Seeds the meta fields alongside initialBody — used when reopening an
     *  existing item for editing, so the form starts from what's stored. */
    initialTitle?: string;
    initialSummary?: string;
    initialCategory?: string;
    initialMimetype?: MimeType;
    initialSlug?: string;
    /** A starting body that, unlike initialBody, still lets a saved draft
     *  restore over it (Article/Card edit seeding). Passed here rather than
     *  written after creation: Solid 2 forbids writes during render. */
    seedBody?: string;
    /**
     * Composer-specific fields (ACL, poll, article language, …) for the
     * autosaved server draft — the same shape the manual save used to build.
     * Omitted, the composer autosaves only the fields this store owns.
     */
    autosaveExtra?: () => Record<string, unknown> | null;
    /**
     * The body autosave stores, when it isn't body() — CardComposer's
     * quote/link/definition templates assemble theirs from sub-form fields,
     * leaving body() empty, so without this they never autosaved at all.
     */
    autosaveBody?: () => string;
    /**
     * Lets a local draft survive an initialBody. Without it a seeded composer
     * never restores (right for edit mode, where initialBody is the stored
     * item) — but a reply is seeded with "@{author} " on every open, which
     * threw away the typed comment and then overwrote it in storage.
     * Returns the body to start from, given the draft and the seed.
     */
    mergeDraft?: (draft: string, initial: string, draftSeed?: string) => string;
    /**
     * false = no server draft, only the local snapshot. For comments and chat:
     * nothing lists their drafts, so each one was an orphan `item` row unless
     * it happened to be sent. Also for post edits, whose draft would reopen as
     * a new post.
     */
    autosave?: boolean;
    /**
     * Throws what would stop a submit (too few poll answers, an empty custom
     * ACL). Runs before the server draft is deleted, so a refused submit
     * leaves it alone.
     */
    validate?: () => void;
    /** Who will read this: asks before an embed shows something restricted to more people. */
    audience?: () => Audience | undefined;
  },
) {
  const DRAFT_KEY = untrack(() => channelKey(`draft:${scope}`)); // fixed per composer
  // What a fresh composer holds that the hub could not take as a draft. Closed,
  // or gone with the app, nothing would show that text again: its scope is
  // never reopened. So the next blank composer of the same kind starts with it.
  const UNSAVED_KEY = untrack(() => channelKey(`unsaved:${scope}`));
  const keepsUnsaved = isFreshScope(scope) && options?.autosave !== false;
  const dropLocal = () => { storageDel(DRAFT_KEY); storageDel(UNSAVED_KEY); };

  async function takeUnsaved(): Promise<SavedDraft | null> {
    const kind = (key: string) => key.slice(0, key.lastIndexOf(":")); // all but openComposer's token
    // ponytail: one still open in another tab isn't known here, and shows up in
    // both; a Web Lock per scope would tell.
    const open = untrack(() => composerEntries().map((e) => channelKey(`unsaved:${e.scope}`)));
    const key = (await storageKeys()).filter((k) => kind(k) === kind(UNSAVED_KEY) && !open.includes(k)).pop();
    if (!key) return null;
    const draft = await storageGet<SavedDraft | null>(key, null);
    // Moved, not dropped: kept until the hub has it, or it is sent or discarded.
    await storageSet(UNSAVED_KEY, draft);
    await storageDel(key);
    return draft;
  }

  const [body, setBody]         = createSignal(options?.initialBody ?? options?.seedBody ?? "");
  const [title, setTitle]       = createSignal(options?.initialTitle ?? "");
  const [summary, setSummary]   = createSignal(options?.initialSummary ?? "");
  const [slug, setSlug]         = createSignal(options?.initialSlug ?? "");
  const [category, setCategory] = createSignal(options?.initialCategory ?? "");
  const [mimetype, setMimetype] = createSignal<MimeType>(options?.initialMimetype ?? "text/bbcode");
  const [submitting, setSubmitting] = createSignal(false);

  // Every composer builds one of these, so this is the single place that can
  // name what is actually being written: a hosted composer's minimized pill
  // shows the title field instead of the generic heading. No frame (locally
  // mounted composer) means nobody is listening.
  const frame = useContext(ComposerFrameContext);
  if (frame) createEffect(() => title().trim(), (t) => { frame.setDocTitle(t); });
  const [error, setError]       = createSignal<string | null>(null);
  // WYSIWYG has nothing meaningful to show for already-encrypted content —
  // bbcodeToHtml() just renders an inert "🔒 Encrypted content" placeholder
  // button for [crypt]...[/crypt] (see bbcode.ts) — so default straight to
  // the Source tab, which shows the real body, whenever we're seeding one.
  const [tab, setTab] = createSignal<"wysiwyg" | "source">(
    options?.initialBody && isEncryptedBody(options.initialBody) ? "source" : "wysiwyg",
  );
  const [loadedDraftId, setLoadedDraftId] = createSignal<string | null>(null);
  // Creation time of the currently-loaded draft, so re-saving it doesn't
  // stomp its original `created` with "now" (cosmetic — see saveAsDraft).
  const [loadedDraftCreated, setLoadedDraftCreated] = createSignal<number | null>(null);
  // Set whenever a saved draft's `extra` bag is restored — either via
  // loadSavedDraft() or the cross-navigation pending-draft below. Composers
  // that pack type-specific fields into `extra` watch this to restore their
  // own local signals (ACL, poll, layout template, …).
  const [restoredExtra, setRestoredExtra] = createSignal<Record<string, unknown> | null>(null);
  // Prevents the autosave effect from running (and deleting the draft) before
  // the async storage read has had a chance to restore the previous body.
  const [initialized, setInitialized] = createSignal(false);

  // True once a local snapshot was restored: content the server has not seen,
  // so the autosave below must not treat it as "nothing changed".
  let restoredLocal = false;

  // On init, a pending-draft (written cross-navigation by the HQ DraftsWidget) takes
  // priority over the regular auto-save; fall back to auto-save if none present.
  const PENDING_KEY = untrack(() => channelKey(`pending-draft:${scope}`));
  storageGet<SavedDraft | null>(PENDING_KEY, null).then(async (pending) => {
    if (!pending && !options?.initialBody && keepsUnsaved) {
      pending = await takeUnsaved();
      restoredLocal = !!pending;
    }
    if (pending && !options?.initialBody) {
      setBody(pending.body);
      setTitle(pending.title);
      setSummary(pending.summary);
      setSlug(pending.slug);
      setCategory(pending.category);
      setMimetype(pending.mimetype);
      setLoadedDraftId(pending.id || null); // "" = the hub never had it
      setLoadedDraftCreated(pending.created);
      if (isEncryptedBody(pending.body)) setTab("source");
      if (pending.extra) setRestoredExtra(pending.extra);
      await storageDel(PENDING_KEY);
    } else if (!options?.initialBody || options.mergeDraft) {
      // Support both the new LocalDraft shape and the old plain-string format
      const raw = await storageGet<LocalDraft | string | null>(DRAFT_KEY, null);
      const local: LocalDraft | null = typeof raw === "string"
        ? { body: raw, title: "", summary: "", slug: "", category: "", mimetype: "text/bbcode" }
        : raw;
      const seed = options?.initialBody;
      const merged = local && seed && options?.mergeDraft
        ? options.mergeDraft(local.body, seed, local.seed)
        : local?.body;
      // merged === seed: the merge kept the seed, so none of the snapshot applies.
      if (local && merged !== undefined && merged !== seed) {
        restoredLocal = true;
        setBody(merged);
        setTitle(local.title);
        setSummary(local.summary);
        setSlug(local.slug);
        setCategory(local.category);
        setMimetype(local.mimetype);
        if (isEncryptedBody(local.body)) setTab("source");
      }
    }
    setInitialized(true);
  });

  // Persist the full local draft while typing; clear when submitted or reset.
  // Guard on `initialized` so the effect doesn't fire (and delete the saved
  // draft) during the async window before storage has been read on mount.
  createEffect((): LocalDraft | null => initialized() ? {
      body:     body(),
      title:    title(),
      summary:  summary(),
      slug:     slug(),
      category: category(),
      mimetype: mimetype(),
      seed:     options?.initialBody,
    } : null, (snapshot) => {
    if (!snapshot) return;
    // An untouched seed is not a draft.
    if (snapshot.body && snapshot.body !== options?.initialBody) storageSet(DRAFT_KEY, snapshot);
    else storageDel(DRAFT_KEY);
  });

  // ── Server autosave ────────────────────────────────────────────────────────
  // The local snapshot above is per-keystroke and is what recovers a composer
  // you closed. This is the *draft* — it reaches /spa/drafts, so it shows up in
  // the drafts widgets and on another device — and is debounced to 5s of quiet
  // because each one is an API write.
  //
  // saveAsDraft() reuses loadedDraftId, so repeated autosaves update one draft
  // item rather than piling up new ones. Failures stay silent: an autosave the
  // user did not ask for must not interrupt them with a toast, and the local
  // snapshot has the content either way.
  const AUTOSAVE_MS = 5000;
  let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
  /** The autosave in flight, so submit() can wait for its draft to exist. */
  let pendingAutosave: Promise<unknown> | undefined;
  // What the composer opened with (a seed, or a server draft just loaded).
  // Until the content differs there is nothing to save: merely opening an edit
  // or a draft and idling used to write one. null = a restored local snapshot,
  // which never matches and so does get saved.
  let baseline: string | null | undefined;

  // Track what a draft is made of, so any of them restarts the countdown.
  createEffect(() => {
    if (!initialized() || options?.autosave === false) return null;
    const draftBody = options?.autosaveBody?.() ?? body();
    // The composer's own extras (CardComposer's card #/deck/template, ACL…)
    // count too — otherwise changing only those never reached the draft.
    const extra = JSON.stringify(options?.autosaveExtra?.() ?? null);
    return { draftBody, snapshot: [draftBody, title(), summary(), slug(), category(), extra].join("\u0000"), submitting: submitting() };
  }, (at) => {
    if (!at) return;
    const { draftBody, snapshot } = at;
    clearTimeout(autosaveTimer);
    if (baseline === undefined) baseline = restoredLocal ? null : snapshot;
    if (!draftBody.trim() || at.submitting || snapshot === baseline) return;
    autosaveTimer = setTimeout(() => {
      pendingAutosave = saveAsDraft(options?.autosaveExtra?.() ?? undefined, options?.autosaveBody?.(), true);
    }, AUTOSAVE_MS);
  });

  onCleanup(() => clearTimeout(autosaveTimer));

  // A fresh composer's local snapshot is never restored (its scope is never
  // reopened blank), so closing it moves the content to the server draft —
  // the one place it can be found again, or UNSAVED_KEY without a hub — and
  // drops the snapshot.
  let submitted = false;
  let disposed = false;
  onCleanup(() => { disposed = true; });
  if (isFreshScope(scope)) onCleanup(() => untrack(() => {
    const draftBody = options?.autosaveBody?.() ?? body();
    if (submitted || !draftBody.trim()) return dropLocal();
    void saveAsDraft(options?.autosaveExtra?.() ?? undefined, options?.autosaveBody?.(), true)
      .then((ok) => { if (ok || keepsUnsaved) storageDel(DRAFT_KEY); });
  }));

  async function submit(extra: ComposerMeta = {}, bodyOverride?: string) {
    let submitBody = bodyOverride ?? body();
    if (!submitBody.trim() || submitting()) return;
    setError(null);
    setSubmitting(true);
    try {
      options?.validate?.();
      const audience = options?.audience?.();
      const checked = audience ? await guardEmbeds(submitBody, audience) : submitBody;
      if (checked === null) return;
      submitBody = checked;
      // A draft is an `item` row holding this same body, and core's "Suppress
      // duplicates" matches any item of the uid with an identical body from the
      // last 2 minutes — unpublished ones included. Left in place, it cancels
      // the post it was a draft of. So drop it first; if the post then fails,
      // loadedDraftId is null and the next autosave creates a fresh one.
      await pendingAutosave;
      const draftId = loadedDraftId();
      if (draftId) {
        setLoadedDraftId(null);
        setLoadedDraftCreated(null);
        await deleteServerDraft(draftId);
      }
      // Before, not after: submitFn closes the composer itself, and the cleanup
      // above would file what was just published as a draft.
      submitted = true;
      await submitFn(submitBody, {
        title:    title(),
        summary:  summary(),
        slug:     slug(),
        category: category(),
        mimetype: mimetype(),
        ...extra,
      });
      // Reset on success
      setBody("");
      setTitle("");
      setSummary("");
      setSlug("");
      setCategory("");
      dropLocal();
    } catch (err) {
      submitted = false;
      // Closed while sending, and it failed: keep the text.
      if (disposed && isFreshScope(scope)) void saveAsDraft(undefined, submitBody, true);
      const msg = truncateError(err instanceof Error ? err.message : translate("editor.submit_failed"));
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setBody("");
    setTitle("");
    setSummary("");
    setSlug("");
    setCategory("");
    setError(null);
    setLoadedDraftId(null);
    setLoadedDraftCreated(null);
    dropLocal();
  }

  function makeDraftPreview(b: string): string {
    return b
      .replace(/<[^>]+>/g, "")
      .replace(/\[[\w/]+(?:=[^\]]+)?\]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
  }

  // bodyOverride: for composers whose real body is assembled from sub-forms
  // rather than typed into the editor (CardComposer's quote/definition/link
  // templates), body() is empty and would save a blank draft. Same override
  // the submit() path takes, for the same reason.
  async function saveAsDraft(
    extra?: Record<string, unknown>,
    bodyOverride?: string,
    /** Autosave: stay silent on failure rather than interrupting the writer. */
    silent = false,
  ): Promise<boolean> {
    const draftBody = bodyOverride ?? body();
    const now = Date.now();
    // Reuse the loaded draft's mid so this updates it in place instead of
    // creating a new draft item every time — saveServerDraft() picks
    // create-vs-update off tempDraft.serverMid.
    const existingId = loadedDraftId();
    const tempDraft: SavedDraft = {
      id: existingId ?? "",
      serverMid: existingId ?? undefined,
      created: existingId ? (loadedDraftCreated() ?? now) : now,
      updated: now,
      preview: makeDraftPreview(draftBody),
      body: draftBody,
      title: title(),
      summary: summary(),
      slug: slug(),
      category: category(),
      mimetype: mimetype(),
      extra: extra ?? null,
    };
    setDraftSaving((n) => n + 1);
    const serverMid = await saveServerDraft(tempDraft, scope).finally(() => setDraftSaving((n) => n - 1));
    if (!serverMid) {
      if (keepsUnsaved) await storageSet(UNSAVED_KEY, tempDraft);
      if (!silent) toast.error(translate("editor.draft_save_failed"));
      return false;
    }
    if (keepsUnsaved) void storageDel(UNSAVED_KEY);
    const draft: SavedDraft = { ...tempDraft, id: serverMid, serverMid };
    setLoadedDraftId(serverMid);
    setLoadedDraftCreated(draft.created);
    setDraftSavedAt(Date.now());
    return true;
  }

  return {
    // State
    body, setBody,
    title, setTitle,
    summary, setSummary,
    slug, setSlug,
    category, setCategory,
    mimetype, setMimetype,
    submitting,
    error,
    tab, setTab,
    restoredExtra,
    // Actions
    submit,
    reset,
  };
}
