import { createSignal, Show, createEffect, untrack } from "solid-js";
import { MdFillSearch, MdFillClose, MdOutlineAdd, MdOutlineSettings } from "solid-icons/md";
import AppConfigModal from "@/modules/settings/views/sections/AppConfigModal";
import { useSearchParams } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageOwnerName } from "@/shared/lib/pageOwnerName";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useViewerRole, usePageNick } from "@utsukta/spa-core/store/site-config";
import { openComposer } from "@/shared/views/modal-host";
import { resetPosts, loadCards } from "../store";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { useIsCardsList } from "../lib/isCardsList";
import { boardView, setBoardView } from "../lib/kanban";
import { fetchKanban } from "../api";
import { IconButton } from "@ui/Button";
import { Input } from "@ui/Field";
import { Tabs } from "@ui/Tabs";
import PageActions, { useMobileActions, usePageSearch } from "@/shared/views/layout/PageActions";

export default function CardsHeaderWidget() {
  const { t, locale } = useI18n();
  const owner = usePageOwnerName();
  const auth = useAuth();
  const role = useViewerRole();
  const nick = usePageNick();
  const isList = useIsCardsList();
  const [searchParams, setSearchParams] = useSearchParams();
  const p = (k: string) => String(searchParams[k] ?? "");
  const activeCategory = () => p("cat");
  const activeTag = () => p("tag");
  const activeDbegin = () => p("dbegin");
  const activeSearch = () => p("search");
  // Same query key as CardsContentWidget and the board — one request.
  const [kanban] = createQueryResource("kanban-config", nick, fetchKanban);
  // resetPosts/loadCards are module-level (../store), so they still work when
  // the composer publishes from another page.
  const openCard = () =>
    openComposer({
      kind: "card",
      scope: "card:new", fresh: true,
      title: t("cards.new_card"),
      props: {
        uid: auth()!.uid,
        nick: nick(),
        onSaved: () => {
          resetPosts();
          void loadCards(nick());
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
  usePageSearch(() => (isList()) ? {
    value: activeSearch(),
    placeholder: t("cards.search_placeholder"),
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
    if (untrack(() => searchParams.new === "1" && role() === "owner")) untrack(openCard);
  });

  return (
    <Show when={isList()}>
      {/* Matches the content widget's width so the title row lines up with
          whichever board is showing. */}
      <div class="space-y-4 max-w-5xl mx-auto">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h1 class="hz-module-title text-xl font-bold text-txt">{owner() === null ? t("cards.title_mine") : t("cards.title_of", { name: owner()! })}</h1>

          <Show when={kanban()?.enabled}>
            <Tabs
              label={t("nav.cards")}
              class="mx-auto"
              value={boardView()}
              onChange={setBoardView}
              items={[
                { value: "board", label: t("cards.view_board") },
                { value: "kanban", label: t("cards.view_kanban") },
              ]}
            />
          </Show>

          <div class="flex items-center gap-1.5">
            <Show when={!mobileActions()}>
              <Show
                when={searchOpen()}
                fallback={
                  <IconButton
                    label={t("cards.search")}
                    variant="outline"
                    pressed={!!activeSearch()}
                    onClick={() => { setSearchInput(activeSearch()); setSearchOpen(true); }}
                  >
                    <MdFillSearch size={15} />
                  </IconButton>
                }
              >
                <form onSubmit={submitSearch} class="flex items-center gap-1">
                  <Input
                    class="w-36"
                    type="search"
                    value={searchInput()}
                    onInput={(e) => setSearchInput(e.currentTarget.value)}
                    placeholder={t("cards.search_placeholder")}
                    autofocus
                    onKeyDown={(e) => { if (e.key === "Escape") setSearchOpen(false); }}
                  />
                  <IconButton label={t("cards.search")} variant="outline" type="submit">
                    <MdFillSearch size={15} />
                  </IconButton>
                  <IconButton label={t("cards.cancel")} size="sm" onClick={() => setSearchOpen(false)}>
                    <MdFillClose size={15} />
                  </IconButton>
                </form>
              </Show>
            </Show>

            <PageActions actions={[
              { label: t("cards.new_card"), icon: MdOutlineAdd, onClick: openCard, primary: true, iconOnly: true, show: role() === "owner" },
              { label: t("settings.integ_configure"), icon: MdOutlineSettings, onClick: () => setConfigOpen(true), overflow: true, show: role() === "owner" },
            ]} />
          </div>
        </div>

        <Show when={activeCategory() || activeTag() || activeDbegin() || activeSearch()}>
          <div class="flex items-center gap-2 px-3 py-2 rounded-lg bg-accent/10 border border-accent/25 text-sm">
            <span class="text-muted">{t("cards.filtered_by")}</span>
            <Show when={activeSearch()}>
              <span class="font-medium text-accent">"{activeSearch()}"</span>
            </Show>
            <Show when={activeCategory()}>
              <span class="font-medium text-accent">{activeCategory()}</span>
            </Show>
            <Show when={activeTag()}>
              <span class="font-medium text-accent">#{activeTag()}</span>
            </Show>
            <Show when={activeDbegin()}>
              <span class="font-medium text-accent">
                {new Date(activeDbegin() + "T00:00:00").toLocaleDateString(locale(), { month: "long", day: "numeric", year: "numeric" })}
              </span>
            </Show>
            <button
              type="button"
              onClick={clearAllFilters}
              class="ml-auto text-xs text-muted hover:text-txt transition-colors"
            >
              {t("cards.clear")}
            </button>
          </div>
        </Show>
        <Show when={configOpen()}>
          <AppConfigModal app="cards" onClose={() => setConfigOpen(false)} />
        </Show>
      </div>
    </Show>
  );
}
