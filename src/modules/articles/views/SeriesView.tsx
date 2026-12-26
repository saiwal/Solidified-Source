// src/modules/articles/views/SeriesView.tsx
import { createMemo, createSignal, createUniqueId, Show, For, createOptimistic, action } from "solid-js";
import { useParams, useNavigate } from "@solidjs/router";
import { MdOutlineEdit, MdFillKeyboard_arrow_up, MdFillKeyboard_arrow_down } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import { useViewerRole, usePageNick } from "@utsukta/spa-core/store/site-config";
import { Modal, modalPanelClass } from "@ui/Modal";
import { BackLink } from "@/shared/views/ui";
import { Skeleton } from "@ui/Skeleton";
import { Motion, pop } from "@/shared/views/anim";
import { fetchSeriesDetail, renameSeries, reorderSeries } from "../api";
import { articlePath } from "@/shared/lib/shareLinks";
import type { Post } from "@utsukta/spa-core/types/post.types";
import { Button, IconButton } from "@ui/Button";
import PageActions from "@/shared/views/layout/PageActions";
import { Input } from "@ui/Field";
import { EmptyState } from "@ui/EmptyState";
import { cardClass } from "@ui/Card";
import { useAsyncQuery } from "@utsukta/spa-core/lib/query";
import { invalidate } from "@utsukta/spa-core/lib/query-client";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { ArticleByline } from "../components/ArticleByline";

function RenameDialog(props: { name: string; onClose: () => void; onRename: (to: string) => Promise<void> }) {
  const { t } = useI18n();
  const id = createUniqueId();
  const [to, setTo] = createSignal(props.name);
  const [busy, setBusy] = createSignal(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const v = to().trim();
    if (!v || v === props.name) return props.onClose();
    setBusy(true);
    try {
      await props.onRename(v);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ui.err_rename"));
      setBusy(false);
    }
  }

  return (
    <Modal onClose={props.onClose} labelledBy={id}>
      <Motion.form {...pop} onSubmit={submit} class={`${modalPanelClass("sm")} p-6 space-y-5`}>
        <h2 id={id} class="text-lg font-semibold text-txt">{t("articles.series_rename")}</h2>
        <Input
          class="w-full"
          type="text"
          required
          autofocus
          value={to()}
          onInput={(e) => setTo(e.currentTarget.value)}
          aria-label={t("articles.series_rename_prompt")}
        />
        <div class="flex justify-end gap-2">
          <Button variant="ghost" onClick={props.onClose}>{t("articles.cancel")}</Button>
          <Button type="submit" disabled={busy()}>{t("articles.rename")}</Button>
        </div>
      </Motion.form>
    </Modal>
  );
}

export default function SeriesView() {
  const params = useParams<{ nick: string; name: string }>();
  const pageNick = usePageNick();
  const nick = () => params.nick || pageNick();
  // Pinned: while this route is being left, the router's params already
  // describe the next page (name gone). Following them would leave this
  // view's read pending forever, and router 2 holds a navigation until
  // pending reads settle — Back changed the URL but never the screen.
  const name = createMemo((prev?: string) => (params.name ? decodeURIComponent(params.name) : prev ?? ""));
  const role = useViewerRole();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const isOwner = () => role() === "owner";
  const fmtDate = (iso: string) =>
    new Date(iso.replace(" ", "T") + "Z").toLocaleDateString(locale(), { year: "numeric", month: "long", day: "numeric" });
  const [renaming, setRenaming] = createSignal(false);

  const key = () => ["series-detail", { nick: nick(), name: name() }] as const;
  const q = useAsyncQuery(() => ({ queryKey: key(), queryFn: ({ queryKey: [, k] }) => fetchSeriesDetail(k.nick, k.name) }));

  // The fetched order, with a move shown at once; a failed save rolls it back.
  const [order, setOrder] = createOptimistic((): Post[] => q.data.articles);

  const persistOrder = action(function* (next: Post[]) {
    setOrder(next);
    try {
      yield reorderSeries(nick(), name(), next.map((a) => a.uuid));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.err_reorder"));
      return;
    }
    yield invalidate(key());
  });

  function move(index: number, dir: -1 | 1) {
    const next = [...order()];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    void persistOrder(next);
  }

  async function rename(to: string) {
    await renameSeries(nick(), name(), to);
    setRenaming(false);
    navigate(`/articles/${nick()}/series/${encodeURIComponent(to)}`, { replace: true });
  }

  return (
		<>
      <div class="hz-series max-w-3xl space-y-6 mx-auto">
        <BackLink fallback={`/articles/${nick()}/series`} label={t("articles.back")} />

        <div class={"hz-series-head flex items-start justify-between gap-3 p-6  " + cardClass()} >
          <div class="min-w-0">
            <h1 class="hz-series-title text-2xl font-bold text-txt">{name()}</h1>
            <AsyncBoundary>
              <p class="hz-series-count text-sm text-muted mt-1 tabular-nums">{t("articles.series_articles_count", { count: order().length })}</p>
            </AsyncBoundary>
          </div>
          <PageActions label={name()} actions={[
            { label: t("articles.series_rename"), icon: MdOutlineEdit, onClick: () => setRenaming(true), show: isOwner() },
          ]} />
        </div>

        <AsyncBoundary fallback={
          <div class={`hz-series-parts p-2 space-y-0.5 ${cardClass()}`} aria-hidden="true">
            <For each={[1, 2, 3, 4, 5]}>
              {() => (
                <div class="hz-series-part flex items-start gap-3 px-3 py-3">
                  <span class="hz-series-num w-7 shrink-0"><Skeleton class="h-5 w-4" /></span>
                  <div class="flex-1 min-w-0 space-y-2">
                    <Skeleton class="h-4 w-3/5" />
                    <Skeleton class="h-3 w-40" />
                  </div>
                </div>
              )}
            </For>
          </div>
        }>
          <Show
            when={order().length > 0}
            fallback={<EmptyState>{t("articles.series_no_series")}</EmptyState>}
          >
            <ol class={"hz-series-parts p-2 space-y-0.5 "+cardClass()}>
              <For each={order()}>
                {(article, i) => (
                  <li class="hz-series-part group flex items-start gap-3 rounded-xl px-3 py-3 hover:bg-elevated/40 transition-colors">
                    <span class="hz-series-num text-lg font-semibold text-muted w-7 shrink-0 tabular-nums leading-snug">{i() + 1}</span>
                    <div class="flex-1 min-w-0 space-y-1">
                      <a
                        href={articlePath(nick(), article)}
                        class="hz-series-link block text-base font-semibold leading-snug text-txt hover:text-accent-txt transition-colors"
                      >
                        {article.title || t("articles.untitled")}
                      </a>
                      <Show when={article.summary}>
                        <p class="hz-article-standfirst text-sm text-muted leading-relaxed line-clamp-2 max-w-prose">{article.summary}</p>
                      </Show>
                      <p class="hz-article-meta flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                        <ArticleByline post={article} class="font-medium text-txt" />
                        <span aria-hidden="true" class="-mx-1.5">·</span>
                        <time class="hz-article-date tabular-nums" datetime={article.created}>{fmtDate(article.created)}</time>
                      </p>
                    </div>
                    <Show when={isOwner()}>
                      <div class="flex items-center shrink-0 -my-1 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                        <IconButton
                          label={t("articles.move_up")}
                          disabled={i() === 0}
                          onClick={() => move(i(), -1)}
                        >
                          <MdFillKeyboard_arrow_up size={18} />
                        </IconButton>
                        <IconButton
                          label={t("articles.move_down")}
                          disabled={i() === order().length - 1}
                          onClick={() => move(i(), 1)}
                        >
                          <MdFillKeyboard_arrow_down size={18} />
                        </IconButton>
                      </div>
                    </Show>
                  </li>
                )}
              </For>
            </ol>
          </Show>
        </AsyncBoundary>
      </div>

      <Show when={renaming()}>
        <RenameDialog name={name()} onClose={() => setRenaming(false)} onRename={rename} />
      </Show>
			</>
  );
}
