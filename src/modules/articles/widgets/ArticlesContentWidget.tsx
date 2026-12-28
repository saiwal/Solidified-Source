import { onCleanup, Show, For, createEffect } from "solid-js";
import { MdOutlineArticle, MdOutlineShare } from "solid-icons/md";
import { useNavigate, useSearchParams } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { hydrateRef } from "@utsukta/spa-core/lib/hydrateRef";
import { posts, loading, failed, retry, hasMore, loadArticles, resetPosts, loadMore } from "../store";
import type { Post } from "@utsukta/spa-core/types/post.types";
import { articlePath, shareTargetForArticle } from "@/shared/lib/shareLinks";
import { openShare } from "@utsukta/spa-core/store/share";
import { useIsArticlesList } from "../lib/isArticlesList";
import LoadFailed from "@/shared/stream/components/LoadFailed";
import { Button, IconButton } from "@ui/Button";
import { beforeFold } from "@utsukta/spa-core/lib/renderBody";
import { cardClass } from "@ui/Card";
import { ArticleByline } from "../components/ArticleByline";
import { Skeleton } from "@ui/Skeleton";

// ── helpers ───────────────────────────────────────────────────────────────────

function excerpt(post: Post, maxLen = 200): { text: string; fromSummary: boolean } {
  // Prefer explicit summary — it's already plain text
  if (post.summary) {
    const text = post.summary.length <= maxLen
      ? post.summary
      : post.summary.slice(0, maxLen).replace(/\s+\S*$/, "") + "…";
    return { text, fromSummary: true };
  }
  // Fall back to body (already rendered HTML): space out block tags so
  // headings don't run together, then let the parser drop tags and decode
  // entities (a regex strip left "&nbsp;" in the text).
  const html = beforeFold(post.body ?? "").replace(/<br\s*\/?>|<\/?(p|div|h[1-6]|li|ul|ol|blockquote|pre|tr|td|table)\b[^>]*>/gi, " $& ");
  const plain = (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return { text: "", fromSummary: false };
  const text = plain.length <= maxLen
    ? plain
    : plain.slice(0, maxLen).replace(/\s+\S*$/, "") + "…";
  return { text, fromSummary: false };
}

function formatDate(iso: string, locale: string): string {
  return new Date(iso.replace(" ", "T") + "Z").toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// ── entry ─────────────────────────────────────────────────────────────────────

// A soft tonal surface (no border) per entry: title, excerpt and quiet details. The title
// is the real link (keyboard, middle-click); the rest of the entry is a mouse
// convenience that goes to the same place.
function ArticleEntry(props: { post: Post; nick: string; onOpen: () => void }) {
  const { t, locale } = useI18n();
  const ex = () => excerpt(props.post);

  return (
    <article
      onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button")) props.onOpen(); }}
      class={"hz-item hz-article-entry group cursor-pointer p-6 " + cardClass()}
    >
      <h2 class="hz-article-title text-lg font-semibold leading-snug">
        <a
          href={articlePath(props.nick, props.post)}
          class="text-txt group-hover:text-accent-txt transition-colors focus-visible:outline-2 focus-visible:outline-accent rounded"
        >
          {props.post.title || t("articles.untitled")}
        </a>
      </h2>

      <Show when={ex().text}>
        <p
          class={`hz-article-standfirst mt-1.5 text-sm leading-relaxed max-w-prose ${ex().fromSummary ? "text-txt" : "text-muted"}`}
          ref={hydrateRef(ex)}
        >
          {ex().text}
        </p>
      </Show>

      <div class="hz-article-meta mt-3 flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-muted">
        <ArticleByline post={props.post} class="font-medium text-txt" />
        <span aria-hidden="true" class="-mx-1.5">·</span>
        <time class="hz-article-date tabular-nums" datetime={props.post.created}>{formatDate(props.post.created, locale())}</time>
        <Show when={props.post.likeCount > 0}>
          <span class="hz-article-likes tabular-nums">♥ {props.post.likeCount}</span>
        </Show>
        <For keyed={false} each={props.post.categories}>
          {(cat) => <span class="hz-article-cat text-accent-txt">{cat()}</span>}
        </For>
        <For keyed={false} each={props.post.tags}>
          {(tag) => <span class="hz-article-tag">#{tag()}</span>}
        </For>
        <IconButton
          label={t("share.action")}
          class="hz-article-share ml-auto -my-2 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => openShare(shareTargetForArticle(props.nick, props.post))}
        >
          <MdOutlineShare size={16} />
        </IconButton>
      </div>
    </article>
  );
}

// ── skeleton ──────────────────────────────────────────────────────────────────

// Same hooks as ArticleEntry, so a theme's layout holds while loading.
function ArticlesListSkeleton() {
  return (
    <div class="hz-articles space-y-3" aria-hidden="true">
      <For each={Array(5).fill(0)}>
        {(_, i) => (
          <div class={`hz-article-entry p-6 ${cardClass()}`}>
            <div class="hz-article-title text-lg"><Skeleton class="h-5 max-w-full" style={{ width: `${14 + ((i() * 5) % 9)}rem` }} /></div>
            <div class="hz-article-standfirst mt-2.5"><Skeleton class="h-3.5 w-4/5" /></div>
            <div class="hz-article-meta mt-4 flex items-center gap-x-3"><Skeleton class="h-3 w-40" /></div>
          </div>
        )}
      </For>
    </div>
  );
}

export default function ArticlesContentWidget() {
  const auth = useAuth();
  const { t } = useI18n();
  const nick = usePageNick();
  const isList = useIsArticlesList();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const str = (k: string) => {
    const v = searchParams[k];
    return (Array.isArray(v) ? v[0] : v) || undefined;
  };

  // Classic Hubzilla filter params (?cat=, ?tag=, ?dbegin=/?dend=, ?search=)
  // are the source of truth, so those URLs keep working when pasted or linked.
  createEffect(() => (auth.loading ? null : {
      nick: nick(),
      params: {
        ...(str("cat") && { cat: str("cat") }),
        ...(str("tag") && { tag: str("tag") }),
        ...(str("dbegin") && { dbegin: str("dbegin") }),
        ...(str("dend") && { dend: str("dend") }),
        ...(str("search") && { search: str("search") }),
      },
    }), (q) => {
    if (q) loadArticles(q.nick, q.params);
  });

  onCleanup(() => resetPosts());

  return (
    <Show when={isList()}>
      {/* Centred at a reading measure */}
      <div class="max-w-3xl mx-auto">
        <div>
          <Show when={!loading()} fallback={<ArticlesListSkeleton />}>
            <Show
              when={posts().length > 0}
              fallback={
                <Show when={!failed()} fallback={<LoadFailed retry={retry} />}>
                  <div class="flex flex-col items-center py-16 gap-3 text-center">
                    <MdOutlineArticle class="w-10 h-10 text-muted/40" />
                    <p class="text-sm text-muted">{t("articles.no_articles")}</p>
                  </div>
                </Show>
              }
            >
              {/* hz-articles / hz-article-*: hooks for overlay themes (gazette's features section). */}
              <div class="hz-articles space-y-3">
                <For each={posts()}>
                  {(post) => (
                    <ArticleEntry
                      post={post}
                      nick={nick()}
                      onOpen={() => navigate(articlePath(nick(), post))}
                    />
                  )}
                </For>
              </div>

              <Show when={!failed()} fallback={<LoadFailed retry={retry} />}>
              <div class="flex justify-center pt-10">
                <Show
                  when={hasMore()}
                  fallback={<p class="text-xs text-muted">{t("articles.all_loaded")}</p>}
                >
                  <Button variant="ghost" onClick={loadMore}>
                    {t("articles.load_more")}
                  </Button>
                </Show>
              </div>
              </Show>
            </Show>
          </Show>
        </div>
      </div>
    </Show>
  );
}
