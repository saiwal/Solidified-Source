// src/modules/articles/views/ArticleView.tsx
import { createSignal, createMemo, createUniqueId, Show, For, createEffect, isPending } from "solid-js";
import { useAsyncQuery } from "@utsukta/spa-core/lib/query";
import { invalidate } from "@utsukta/spa-core/lib/query-client";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useParams, useNavigate } from "@solidjs/router";
import { fetchArticle, deleteArticle, fetchArticleHistory, restoreArticleRevision, type ArticleRevision } from "../api";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { articlePath, shareTargetForArticle } from "@/shared/lib/shareLinks";
import { openShare } from "@utsukta/spa-core/store/share";
import { openComposer } from "@/shared/views/modal-host";
import { languageLabel } from "@utsukta/spa-core/lib/languages";
import DOMPurify from "dompurify";
import { hydrateLatex } from "@utsukta/spa-core/lib/hydrateLatex";
import { hydrateMermaid } from "@utsukta/spa-core/lib/hydrateMermaid";
import { ArticleByline } from "../components/ArticleByline";
import ReviewPanel, { reviewThreads } from "../components/ReviewPanel";
import { markComments, paintCommentMarks, selectionQuote } from "../lib/commentMarks";
import { useToc } from "@utsukta/spa-core/lib/useToc";
import { usePlyr } from "@utsukta/spa-core/lib/usePlyr";
import { useLightbox } from "@utsukta/spa-core/lib/useLightbox";
import { useEmbeds } from "@utsukta/spa-core/lib/useEmbeds";
import ArticleToc from "@/shared/views/ArticleToc";
import { usePageNick, useViewerRole } from "@utsukta/spa-core/store/site-config";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { BiRegularEdit, BiRegularTrash } from "solid-icons/bi";
import {
  MdOutlineShare,
  MdOutlineTranslate,
  MdOutlineMore_horiz,
  MdOutlineHistory,
} from "solid-icons/md";
import { Modal, modalPanelClass } from "@ui/Modal";
import { BackLink } from "@/shared/views/ui";
import { Motion, pop } from "@/shared/views/anim";
import ItemDiscussion from "@/shared/views/ItemDiscussion";
import AttachmentList from "@/shared/stream/components/AttachmentList";
import { rootRelativeLinks } from "@utsukta/spa-core/lib/renderBody";
import { Button, IconButton } from "@ui/Button";
import { Menu, MenuItem, MenuSeparator } from "@ui/Menu";
import PageActions, { useMobileActions } from "@/shared/views/layout/PageActions";

import { cardClass } from "@ui/Card";
import { Skeleton } from "@ui/Skeleton";
// ── delete confirm ────────────────────────────────────────────────────────────

function DeleteDialog(props: { uuid: string; onDeleted: () => void; onCancel: () => void }) {
  const { t } = useI18n();
  const id = createUniqueId();
  const [deleting, setDeleting] = createSignal(false);

  const confirm = async () => {
    setDeleting(true);
    try {
      await deleteArticle(props.uuid);
      props.onDeleted();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("articles.delete_failed"));
      setDeleting(false);
    }
  };

  return (
    <Modal onClose={props.onCancel} labelledBy={id}>
      <Motion.div {...pop} class={`${modalPanelClass("sm")} p-6 space-y-5`}>
        <h2 id={id} class="text-lg font-semibold text-txt">{t("articles.delete_article")}</h2>
        <p class="text-sm text-muted">{t("articles.delete_confirm")}</p>
        <div class="flex justify-end gap-2">
          <Button variant="ghost" onClick={props.onCancel}>{t("articles.cancel")}</Button>
          <Button variant="danger" onClick={confirm} disabled={deleting()}>
            {deleting() ? t("articles.deleting") : t("articles.delete")}
          </Button>
        </div>
      </Motion.div>
    </Modal>
  );
}

/**
 * An article's saved versions (Articles::getHistory), newest first, for the
 * owner and its editors. Restoring saves the chosen version as a new one, so
 * nothing is lost by it.
 */
function HistoryDialog(props: { nick: string; uuid: string; onRestored: () => void; onClose: () => void }) {
  const { t, locale } = useI18n();
  const id = createUniqueId();
  const [revisions] = createQueryResource("article-history", () => ({ nick: props.nick, uuid: props.uuid }),
    (k) => fetchArticleHistory(k.nick, k.uuid));
  const [picked, setPicked] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  const shown = (): ArticleRevision | undefined => revisions()?.[picked()];
  const when = (at: string) =>
    new Date(at.replace(" ", "T") + "Z").toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });

  const restore = async (at: string) => {
    setBusy(true);
    try {
      await restoreArticleRevision(props.nick, props.uuid, at);
      toast.success(t("articles.history_restored"));
      props.onRestored();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("articles.history_restore_failed"));
      setBusy(false);
    }
  };

  return (
    <Modal onClose={props.onClose} labelledBy={id}>
      <Motion.div {...pop} class={`${modalPanelClass("xl")} p-4 sm:p-6 space-y-4`}>
        <h2 id={id} class="text-lg font-semibold text-txt">{t("articles.history_title")}</h2>
        <Show when={!revisions.loading} fallback={<div class="h-40 rounded bg-elevated animate-pulse motion-reduce:animate-none" />}>
          <Show when={(revisions() ?? []).length > 1} fallback={<p class="text-sm text-muted">{t("articles.history_empty")}</p>}>
            <div class="flex flex-col sm:flex-row gap-4 min-h-0">
              <ul class="sm:w-56 shrink-0 max-h-48 sm:max-h-96 overflow-y-auto space-y-1" aria-label={t("articles.history")}>
                <For each={revisions() ?? []}>
                  {(v, i) => (
                    <li>
                      <button type="button" aria-pressed={picked() === i() ? "true" : "false"} onClick={() => void setPicked(i())}
                        class={["w-full text-left rounded-lg px-2.5 py-1.5 text-sm transition-colors",
                          picked() === i() ? "bg-accent-muted text-accent-txt" : "hover:bg-elevated text-txt"]}>
                        <span class="block font-medium truncate">{when(v.at)}</span>
                        <span class="block text-xs text-muted truncate">
                          {v.by.name || "?"}{i() === 0 ? ` · ${t("articles.history_current")}` : ""}
                        </span>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
              <Show when={shown()}>
                {(v) => (
                  <div class="flex-1 min-w-0 space-y-2">
                    <p class="font-semibold text-txt break-words">{v().title || t("articles.untitled")}</p>
                    <Show when={v().summary}><p class="text-sm text-muted break-words">{v().summary}</p></Show>
                    <pre class="max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-sm text-txt font-sans bg-elevated rounded-lg p-3">{v().body}</pre>
                  </div>
                )}
              </Show>
            </div>
          </Show>
        </Show>
        <div class="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={props.onClose}>{t("articles.close")}</Button>
          <Show when={picked() > 0 && shown()}>
            {(v) => (
              <Button variant="primary" disabled={busy()} onClick={() => void restore(v().at)}>
                {t("articles.history_restore")}
              </Button>
            )}
          </Show>
        </div>
      </Motion.div>
    </Modal>
  );
}

// ── main view ─────────────────────────────────────────────────────────────────

export default function ArticleView() {
  const params = useParams<{ nick: string; uuid: string }>();
  const pageNick = usePageNick();
  const nick = () => params.nick || pageNick();
  const role = useViewerRole();
  const auth = useAuth();
  const { t, locale } = useI18n();
  const navigate = useNavigate();

  // Solid 2 async read: data() is not ready until the article lands, and the
  // render below sits in an AsyncBoundary that shows the skeleton meanwhile.
  // Moving to another article keeps this one on screen (dimmed) until the
  // next is ready. Same cache key the old createQueryResource used.
  // Pinned: while this route is being left, the router's params already
  // describe the next page (uuid gone). Following them would leave this
  // view's read pending forever, and router 2 holds a navigation until
  // pending reads settle — Back changed the URL but never the screen.
  const uuid = createMemo((prev?: string) => params.uuid || prev || "");
  const key = () => ["article-detail", { nick: nick(), uuid: uuid() }] as const;
  const q = useAsyncQuery(() => ({ queryKey: key(), queryFn: ({ queryKey: [, k] }) => fetchArticle(k.nick, k.uuid) }));
  const data = () => q.data;
  /** Refetch the article + comments; resolves once they've landed. */
  const reload = () => invalidate(key());

  const rendered = () => markComments(rootRelativeLinks(DOMPurify.sanitize(data().article.body ?? "")));

  // Canonicalize the URL to the slug once the article's loaded — covers both
  // a bookmarked uuid link on an article that's since gained a slug, and a
  // slug change from editing.
  createEffect(() => ({ canonical: articlePath(nick(), data().article), here: `/articles/${nick()}/${uuid()}` }), (at) => {
    if (at.here !== at.canonical) navigate(at.canonical, { replace: true });
  });

  // ── Deleting state ────────────────────────────────────────────────────────
  const [confirmDelete, setConfirmDelete] = createSignal(false);
  const [historyOpen, setHistoryOpen] = createSignal(false);

  // ── Editing / translating ─────────────────────────────────────────────────
  // Both hand the composer to ModalHost, so it can be docked or minimized
  // while the article itself stays on screen. `initial` is read eagerly here,
  // which is also what the two <Show>-mounted modals used to do on open.
  // reload() refetches this route's query: if the composer saves after the
  // reader has navigated away it just refreshes a cache entry nobody shows.
  type Article = ReturnType<typeof data>["article"];

  const openEditor = (article: Article) =>
    openComposer({
      kind: "article",
      scope: `article:edit:${article.uuid}`,
      title: t("articles.edit_article"),
      props: {
        // A remote editor has no local account here.
        uid: auth()?.uid ?? 0,
        nick: nick(),
        coauthor: !isOwner(),
        initial: {
          uuid:          article.uuid,
          iid:           article.iid,
          mid:           article.mid,
          editors:       article.editors,
          editor_groups: article.editor_groups,
          title:         article.title,
          summary:       article.summary ?? "",
          slug:          article.slug ?? "",
          // Must be passed: the composer sends `category` on save and the
          // server treats it as authoritative, so omitting it here meant
          // every edit saved "" and cleared the article's categories.
          category:      (article.categories ?? []).join(", "),
          body:          article.rawBody ?? "",
          public_policy: article.publicPolicy,
          allow_cid:     article.allowCid,
          allow_gid:     article.allowGid,
          deny_cid:      article.denyCid,
          deny_gid:      article.denyGid,
          lang:          article.lang,
          series:        article.series,
          mimetype:      article.mimetype,
        },
        onSaved: () => void reload(),
      },
    });

  const openTranslation = (article: Article) =>
    openComposer({
      kind: "article",
      scope: `article:new:translation:${article.uuid}`, fresh: true,
      title: t("articles.add_translation"),
      props: {
        uid: auth()!.uid,
        nick: nick(),
        translationOf: {
          uuid: article.uuid,
          excludeLangs: [
            article.lang,
            ...(article.translations ?? []).map((tr) => tr.lang),
          ].filter((l): l is string => !!l),
        },
        onSaved: () => void reload(),
      },
    });


  function shareArticle() {
    openShare(shareTargetForArticle(nick(), data().article));
  }

  // TOC
  let bodyRef: HTMLDivElement | undefined;
  createEffect(rendered, (html) => {
    if (html && bodyRef) { hydrateLatex(bodyRef); hydrateMermaid(bodyRef); }
  });

  // ── Review threads on the text (contributors' articles) ──────────────────
  // A selection in the body offers "Comment"; taking it hands the words to the
  // ReviewPanel's note box. A highlight and its thread select each other.
  let bodyWrapRef: HTMLDivElement | undefined;
  const [draftAnchor, setDraftAnchor] = createSignal<{ quote: string; nth: number } | null>(null);
  const [selOffer, setSelOffer] = createSignal<{ quote: string; nth: number; top: number; left: number } | null>(null);
  const [activeThread, setActiveThread] = createSignal<string | null>(null);
  const openThreads = createMemo(() =>
    new Set(reviewThreads(data()?.article.review?.log ?? []).filter((th) => !th.resolved).map((th) => th.id)));
  createEffect(() => [rendered(), openThreads(), activeThread()] as const, ([, open, active]) => {
    // Next frame: on a refetch the apply can run before innerHTML has the new body.
    const raf = requestAnimationFrame(() => bodyRef && paintCommentMarks(bodyRef, open, active));
    return () => cancelAnimationFrame(raf);
  });
  const offerSelection = () => {
    const q = data()?.article.review?.can_comment && bodyRef && bodyWrapRef ? selectionQuote(bodyRef) : null;
    if (!q) return setSelOffer(null);
    const box = bodyWrapRef!.getBoundingClientRect();
    setSelOffer({ quote: q.quote, nth: q.nth, top: q.rect.top - box.top, left: q.rect.left - box.left + q.rect.width / 2 });
  };
  const takeSelection = () => {
    const o = selOffer();
    if (!o) return;
    setDraftAnchor({ quote: o.quote, nth: o.nth });
    setSelOffer(null);
    window.getSelection()?.removeAllRanges();
    requestAnimationFrame(() => document.getElementById("hz-review-note")?.focus());
  };
  const pickThread = (id: string, from: "text" | "panel") => {
    setActiveThread(id);
    requestAnimationFrame(() => {
      const target = from === "text"
        ? document.getElementById(`hz-thread-${id}`)
        : bodyRef?.querySelector(`mark.hz-cmark[data-comment="${id}"]`);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };
  const onBodyClick = (e: MouseEvent) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>("mark.hz-cmark.is-open");
    if (m?.dataset.comment) pickThread(m.dataset.comment, "text");
  };
  const { toc, activeId } = useToc(rendered, () => bodyRef);
  usePlyr(() => bodyRef, rendered);
  useLightbox(() => (rendered(), bodyRef));
  useEmbeds(() => bodyRef, rendered);

  const isOwner = () => role() === "owner";
  // The owner, or someone the owner named an editor (Articles::afterSingle).
  const canEdit = () => isOwner() || !!data()?.article.canEdit;
  // Awaiting approval or declined: not published, so no reactions or comments.
  const held = () => !!data()?.article.pending || !!data()?.article.declined;
  const mobileActions = useMobileActions();
  const fmtDate = (iso: string) =>
    new Date(iso.replace(" ", "T") + "Z").toLocaleDateString(locale(), { year: "numeric", month: "long", day: "numeric" });

  return (
    <div class="relative max-w-5xl mx-auto">
      <AsyncBoundary fallback={<ArticleViewSkeleton />}>
      <Show when={data()}>
        {(d) => (
          <div class={["xl:flex xl:gap-8 transition-opacity", { "opacity-60": isPending(() => data()) }]}>
            {/* ── TOC — sticky sidebar on xl+, sticky collapsed launcher below xl ── */}
            <ArticleToc entries={toc()} activeId={activeId()} label={t("articles.on_this_page")} />

            {/* ── Article ── */}
            {/* hz-article-*: hooks for overlay themes (gazette's feature page). */}
            <article class={`hz-article-page ${cardClass()} min-w-0 flex-1 max-w-none xl:max-w-3xl p-4 sm:p-6`}>
              <div class="space-y-8">
                <div class="flex items-center justify-between gap-2">
                  <BackLink fallback={`/articles/${nick()}`} label={t("articles.back")} />
                </div>

                {/* Header — title, summary, byline row */}
                <header class="hz-article-head space-y-3">
                  <h1 class="hz-article-headline text-2xl font-bold leading-tight text-txt">
                    {d().article.title || t("articles.untitled")}
                  </h1>

                  <Show when={d().article.summary}>
                    <p class="hz-article-standfirst text-base text-muted leading-relaxed max-w-prose">
                      {d().article.summary}
                    </p>
                  </Show>

                  {/* Byline, paper style: the authors, then date · language ·
                      keywords between hairlines; actions on the right. */}
                  <div class="hz-article-byline flex items-start gap-x-3 gap-y-2 flex-wrap mt-2 py-3 border-y border-rim">
                    <div class="min-w-0 mr-auto space-y-1">
                      <ArticleByline post={d().article} class="block text-sm font-semibold text-txt leading-snug" />
                      <p class="hz-article-dateline flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        <time class="tabular-nums" datetime={d().article.created}>{fmtDate(d().article.created)}</time>
                        <Show when={d().article.lang}>
                          <span aria-hidden="true">·</span>
                          <span>{languageLabel(d().article.lang!)}</span>
                        </Show>
                        <For each={d().article.categories ?? []}>
                          {(cat) => (
                            <>
                              <span aria-hidden="true">·</span>
                              <a href={`/articles/${nick()}?cat=${encodeURIComponent(cat)}`} class="hz-article-keyword text-accent-txt hover:underline">{cat}</a>
                            </>
                          )}
                        </For>
                      </p>
                    </div>

                  {/* Only while held: such an article has no action row below, which
                      otherwise carries all of these. Below lg it's the mobile ⋮ menu. */}
                  <Show when={held()}>
                  <PageActions mobileOnly label={d().article.title || undefined} actions={[
                    { label: t("share.action"), icon: MdOutlineShare, onClick: shareArticle },
                    { label: t("articles.edit_article"), icon: BiRegularEdit, onClick: () => openEditor(d().article), primary: true, show: canEdit() },
                    { label: t("articles.history"), icon: MdOutlineHistory, onClick: () => setHistoryOpen(true), show: canEdit() },
                    { label: t("articles.add_translation"), icon: MdOutlineTranslate, onClick: () => openTranslation(d().article), show: isOwner() },
                    { label: t("articles.delete_article"), icon: BiRegularTrash, onClick: () => setConfirmDelete(true), show: isOwner() || !!d().article.review?.is_author },
                  ]} />
                  <Show when={!mobileActions()}>
                    <div class="flex items-center gap-1 -mr-2">
                      <IconButton label={t("share.action")} onClick={shareArticle}>
                        <MdOutlineShare size={18} />
                      </IconButton>

                      <Show when={canEdit()}>
                        <Menu
                          label={t("articles.more")}
                          class="w-56"
                          trigger={(p) => (
                            <IconButton label={t("articles.more")} {...p}>
                              <MdOutlineMore_horiz size={18} />
                            </IconButton>
                          )}
                        >
                          <MenuItem icon={<BiRegularEdit size={16} />} onClick={() => openEditor(d().article)}>
                            {t("articles.edit_article")}
                          </MenuItem>
                          <MenuItem icon={<MdOutlineHistory size={16} />} onClick={() => setHistoryOpen(true)}>
                            {t("articles.history")}
                          </MenuItem>
                          <Show when={isOwner()}>
                            <MenuItem icon={<MdOutlineTranslate size={16} />} onClick={() => openTranslation(d().article)}>
                              {t("articles.add_translation")}
                            </MenuItem>
                          </Show>
                          {/* The owner, or a contributor deleting their own held article. */}
                          <Show when={isOwner() || !!d().article.review?.is_author}>
                            <MenuSeparator />
                            <MenuItem icon={<BiRegularTrash size={16} />} danger onClick={() => setConfirmDelete(true)}>
                              {t("articles.delete_article")}
                            </MenuItem>
                          </Show>
                        </Menu>
                      </Show>
                    </div>
                  </Show>
                  </Show>
                  </div>

                  <Show when={d().article.series || (d().article.translations ?? []).length > 0}>
                    <div class="hz-article-series space-y-0.5 text-sm text-muted">
                      <Show when={d().article.series}>
                        <p>
                          <a
                            href={`/articles/${nick()}/series/${encodeURIComponent(d().article.series!.name)}`}
                            class="hover:text-accent-txt transition-colors"
                          >
                            {t("articles.part_of_series", {
                              order: String(d().article.series!.order ?? "?"),
                              name: d().article.series!.name,
                            })}
                          </a>
                        </p>
                      </Show>
                      <Show when={(d().article.translations ?? []).length > 0}>
                        <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>{t("articles.translations_label")}</span>
                          <For each={d().article.translations ?? []}>
                            {(tr) => (
                              <a href={tr.viewUrl} class="text-accent-txt hover:underline">{languageLabel(tr.lang)}</a>
                            )}
                          </For>
                        </p>
                      </Show>
                    </div>
                  </Show>
                </header>

                {/* A contributor's article: its review, for the author and reviewers. */}
                <Show when={d().article.review}>
                  {(review) => (
                    <ReviewPanel
                      nick={nick()}
                      uuid={d().article.uuid}
                      review={review()}
                      onChanged={() => void reload()}
                      draft={draftAnchor()}
                      onClearDraft={() => setDraftAnchor(null)}
                      active={activeThread()}
                      onSelect={(id) => pickThread(id, "panel")}
                    />
                  )}
                </Show>

                {/* Body (and, under review, the "Comment" offer over a selection) */}
                <div ref={bodyWrapRef} class="relative">
                  <div
                    ref={bodyRef}
                    class="hz-article-body prose dark:prose-invert max-w-none"
                    // The browser hyphenates and reads aloud by it.
                    lang={d().article.lang || undefined}
                    // eslint-disable-next-line solid/no-innerhtml
                    innerHTML={rendered()}
                    onMouseUp={offerSelection}
                    onKeyUp={offerSelection}
                    onClick={onBodyClick}
                  />
                  <Show when={selOffer()}>
                    {(o) => (
                      <Button
                        size="sm"
                        class="absolute z-10 -translate-x-1/2 -translate-y-full shadow-md"
                        style={{ top: `${o().top - 6}px`, left: `${o().left}px` }}
                        // Keep the selection while the button takes the click.
                        onMouseDown={(e: MouseEvent) => e.preventDefault()}
                        onClick={takeSelection}
                      >
                        {t("articles.review_comment_on_selection")}
                      </Button>
                    )}
                  </Show>
                </div>

                {/* Attachments (files, video/audio, links) */}
                <Show when={(d().article.attachments?.length ?? 0) > 0}>
                  <AttachmentList attachments={d().article.attachments!} />
                </Show>

                {/* Reactions and comments, as on a post. Not on a held (unpublished)
                    contributor article — its talk is the review. */}
                <Show when={!held()}>
                  <ItemDiscussion
                    item={d().article}
                    comments={d().comments}
                    onReload={reload}
                    host={{
                      onShare: shareArticle,
                      get onEdit() { return canEdit() ? () => openEditor(d().article) : undefined; },
                      get onDelete() {
                        return isOwner() || d().article.review?.is_author
                          ? async () => { await deleteArticle(d().article.uuid); navigate(`/articles/${nick()}`); }
                          : undefined;
                      },
                      get menu() {
                        return (
                          <>
                            <Show when={canEdit()}>
                              <MenuItem icon={<MdOutlineHistory size={15} />} onClick={() => setHistoryOpen(true)}>
                                {t("articles.history")}
                              </MenuItem>
                            </Show>
                            <Show when={isOwner()}>
                              <MenuItem icon={<MdOutlineTranslate size={15} />} onClick={() => openTranslation(d().article)}>
                                {t("articles.add_translation")}
                              </MenuItem>
                            </Show>
                          </>
                        );
                      },
                    }}
                  />
                </Show>
              </div>

              <Show when={historyOpen()}>
                <HistoryDialog
                  nick={nick()}
                  uuid={d().article.uuid}
                  onRestored={() => { setHistoryOpen(false); void reload(); }}
                  onClose={() => setHistoryOpen(false)}
                />
              </Show>

              <Show when={confirmDelete()}>
                <DeleteDialog
                  uuid={d().article.uuid}
                  onDeleted={() => navigate(`/articles/${nick()}`)}
                  onCancel={() => setConfirmDelete(false)}
                />
              </Show>
            </article>
          </div>
        )}
      </Show>
      </AsyncBoundary>
    </div>
  );
}

function ArticleViewSkeleton() {
  return (
    <div class="xl:flex xl:gap-8" aria-hidden="true">
      <div class={`hz-article-page ${cardClass()} min-w-0 flex-1 max-w-none xl:max-w-3xl p-4 sm:p-6`}>
        <div class="space-y-8">
          <div class="flex items-center"><Skeleton class="h-4 w-16" /></div>
          <div class="hz-article-head space-y-3">
            <Skeleton class="h-7 w-3/4" />
            <Skeleton class="h-4 w-2/3" />
            <div class="hz-article-byline mt-2 py-3 border-y border-rim space-y-2">
              <Skeleton class="h-3.5 w-32" />
              <Skeleton class="h-3 w-48" />
            </div>
          </div>
          <div class="hz-article-body space-y-2.5">
            <For each={Array(8).fill(0)}>
              {(_, i) => <Skeleton class="h-3" style={{ width: `${80 + ((i() * 7) % 20)}%` }} />}
            </For>
          </div>
        </div>
      </div>
    </div>
  );
}
