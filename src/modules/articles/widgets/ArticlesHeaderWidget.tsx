// Same layout as the Cards header: title left, Articles | Series switcher in
// the middle, search + New article on the right. Shown on the list and on the
// series index; the filter line only on the list.
import { createSignal, Show, createEffect, untrack } from "solid-js";
import { MdFillSearch, MdFillClose, MdOutlineAdd, MdOutlineSettings } from "solid-icons/md";
import AppConfigModal from "@/modules/settings/views/sections/AppConfigModal";
import { useNavigate, useSearchParams } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageOwnerName } from "@/shared/lib/pageOwnerName";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useViewerRole, usePageNick } from "@utsukta/spa-core/store/site-config";
import { openComposer } from "@/shared/views/modal-host";
import { resetPosts, loadArticles, canCreate } from "../store";
import { useArticlesSection } from "../lib/isArticlesList";
import { Button, IconButton } from "@ui/Button";
import { Input } from "@ui/Field";
import { Tabs } from "@ui/Tabs";
import PageActions, { useMobileActions, usePageSearch } from "@/shared/views/layout/PageActions";

export default function ArticlesHeaderWidget() {
  const { t, locale } = useI18n();
  const owner = usePageOwnerName();
  const auth = useAuth();
  const role = useViewerRole();
  const nick = usePageNick();
  const section = useArticlesSection();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const p = (k: string) => String(searchParams[k] ?? "");
  const activeCategory = () => p("cat");
  const activeTag = () => p("tag");
  const activeDbegin = () => p("dbegin");
  const activeSearch = () => p("search");
  // resetPosts/loadArticles are module-level (../store), so they still work
  // when the composer publishes from another page.
  const openArticle = () =>
    openComposer({
      kind: "article",
      scope: "article:new", fresh: true,
      title: t("articles.new_article"),
      props: {
        // A remote contributor has no local account here.
        uid: auth()?.uid ?? 0,
        nick: nick(),
        // A contributor's article goes to the owner for approval.
        coauthor: untrack(() => role() !== "owner"),
        onSaved: () => {
          resetPosts();
          void loadArticles(nick());
        },
      },
    });
  const [configOpen, setConfigOpen] = createSignal(false);
  const [searchOpen, setSearchOpen] = createSignal(untrack(() => !!activeSearch()));
  const [searchInput, setSearchInput] = createSignal(untrack(activeSearch));

  // `query` is passed by callers that just set searchInput: Solid 2 batches
  // the write, so reading the signal back here would still see the old text.
  const submitSearch = (e?: Event, query = searchInput()) => {
    e?.preventDefault();
    const q = query.trim();
    setSearchParams({ search: q || undefined, cat: undefined, tag: undefined, dbegin: undefined, dend: undefined });
    if (!q) setSearchOpen(false);
  };

  // On mobile the search is the floating search button instead.
  const mobileActions = useMobileActions();
  usePageSearch(() => (section() === "list") ? {
    value: activeSearch(),
    placeholder: t("articles.search_placeholder"),
    onSearch: (q) => { setSearchInput(q); submitSearch(undefined, q); },
    onClear: () => { setSearchInput(""); submitSearch(undefined, ""); },
  } : undefined);

  const clearAllFilters = () => {
    setSearchInput("");
    setSearchOpen(false);
    setSearchParams({ search: undefined, cat: undefined, tag: undefined, dbegin: undefined, dend: undefined });
  };

  let initialized = false;
  createEffect(() => auth.loading, (loading) => {
    if (loading) return;
    if (initialized) return;
    initialized = true;
    // One-shot: ?new=1 opens the composer once.
    if (untrack(() => searchParams.new === "1" && role() === "owner")) untrack(openArticle);
  });

  const SECTIONS = [
    ["list", "articles.title", ""],
    ["series", "articles.series_index_title", "/series"],
  ] as const;

  return (
    <Show when={section()}>
      <div class="space-y-3 max-w-5xl mx-auto">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h1 class="hz-module-title text-xl font-bold text-txt">{owner() === null ? t("articles.title_mine") : t("articles.title_of", { name: owner()! })}</h1>

          <Tabs
            label={t("nav.articles")}
            class="mx-auto"
            value={section()!}
            onChange={(key) => navigate(`/articles/${nick()}${SECTIONS.find(([k]) => k === key)![2]}`)}
            items={SECTIONS.map(([key, label]) => ({ value: key, label: t(label) }))}
          />

          <div class="flex items-center gap-1.5">
            <Show when={section() === "list" && !mobileActions()}>
              <Show
                when={searchOpen()}
                fallback={
                  <IconButton
                    label={t("articles.search")}
                    variant="outline"
                    class="relative"
                    onClick={() => { setSearchInput(activeSearch()); setSearchOpen(true); }}
                  >
                    <MdFillSearch size={15} />
                    <Show when={activeSearch()}>
                      <span class="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent" />
                    </Show>
                  </IconButton>
                }
              >
                <form onSubmit={submitSearch} class="flex items-center gap-1">
                  <Input
                    class="w-36"
                    type="search"
                    value={searchInput()}
                    onInput={(e) => setSearchInput(e.currentTarget.value)}
                    placeholder={t("articles.search_placeholder")}
                    aria-label={t("articles.search")}
                    autofocus
                    onKeyDown={(e) => { if (e.key === "Escape") setSearchOpen(false); }}
                  />
                  <IconButton label={t("articles.search")} variant="outline" type="submit">
                    <MdFillSearch size={15} />
                  </IconButton>
                  <IconButton label={t("articles.cancel")} size="sm" onClick={() => setSearchOpen(false)}>
                    <MdFillClose size={15} />
                  </IconButton>
                </form>
              </Show>
            </Show>

            <PageActions actions={[
              { label: t("articles.new_article"), icon: MdOutlineAdd, onClick: openArticle, primary: true, iconOnly: true, show: role() === "owner" || canCreate() },
              { label: t("settings.integ_configure"), icon: MdOutlineSettings, onClick: () => setConfigOpen(true), overflow: true, show: role() === "owner" },
            ]} />
          </div>
        </div>

        <Show when={section() === "list" && (activeCategory() || activeTag() || activeDbegin() || activeSearch())}>
          <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm">
            <span class="text-muted">{t("articles.filtered_by")}</span>
            <Show when={activeSearch()}>
              <span class="font-medium text-accent-txt">"{activeSearch()}"</span>
            </Show>
            <Show when={activeCategory()}>
              <span class="font-medium text-accent-txt">{activeCategory()}</span>
            </Show>
            <Show when={activeTag()}>
              <span class="font-medium text-accent-txt">#{activeTag()}</span>
            </Show>
            <Show when={activeDbegin()}>
              <span class="font-medium text-accent-txt">
                {new Date(activeDbegin() + "T00:00:00").toLocaleDateString(locale(), { month: "long", day: "numeric", year: "numeric" })}
              </span>
            </Show>
            <Button variant="ghost" size="sm" onClick={clearAllFilters}>
              <MdFillClose size={12} />
              {t("articles.clear")}
            </Button>
          </div>
        </Show>
        <Show when={configOpen()}>
          <AppConfigModal app="articles" onClose={() => setConfigOpen(false)} />
        </Show>
      </div>
    </Show>
  );
}
