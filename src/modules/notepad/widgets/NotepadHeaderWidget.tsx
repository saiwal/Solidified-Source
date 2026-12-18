import { Show } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { MdOutlineAdd } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";


import PageActions, { useMobileActions, usePageSearch } from "@/shared/views/layout/PageActions";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { openNoteComposer } from "../compose";
import { PageSearchButton } from "@/shared/views/search/CommandPalette";

export default function NotepadHeaderWidget() {
  const { t, locale } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const auth = useAuth();
  const role = useViewerRole();

  const activeTag = () => String(searchParams.tag ?? "");
  const activeDbegin = () => String(searchParams.dbegin ?? "");
  const activeSearch = () => String(searchParams.search ?? "");
  const hasFilters = () => !!(activeTag() || activeDbegin() || activeSearch());
  const submitSearch = (query: string) => {
    const q = query.trim();
    setSearchParams({ search: q || undefined });
  };

  // On mobile the search is the floating search button instead.
  const mobileActions = useMobileActions();
  usePageSearch(() => (true) ? {
    value: activeSearch(),
    placeholder: t("notepad.search_placeholder"),
    onSearch: (q) => { submitSearch(q); },
    onClear: () => { submitSearch(""); },
  } : undefined);

  const clearAllFilters = () => {
    setSearchParams({
      tag: undefined,
      dbegin: undefined,
      dend: undefined,
      search: undefined,
    });
  };

  return (
    <>
      <div class="max-w-5xl mx-auto space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h1 class="text-xl font-bold text-txt mr-auto">{t("notepad.title")}</h1>

          <Show when={!mobileActions()}>
            <PageSearchButton label={t("notepad.search")} active={!!activeSearch()} />
          </Show>
          <PageActions actions={[{
            label: t("notepad.new_note"),
            icon: MdOutlineAdd,
            primary: true,
            iconOnly: true,
            show: role() === "owner",
            onClick: () => openNoteComposer(auth()?.nick ?? "", t("notepad.new_note")),
          }]} />
        </div>
      </div>
      <div class="max-w-3xl mx-auto space-y-3">
        <Show when={hasFilters()}>
          <div class="flex items-center gap-2 text-sm text-muted">
            <Show when={activeSearch()}>
              <span>"{activeSearch()}"</span>
            </Show>
            <Show when={activeTag()}>
              <span>#{activeTag()}</span>
            </Show>
            <Show when={activeDbegin()}>
              <span>
                {new Date(`${activeDbegin()}T00:00:00`).toLocaleDateString(
                  locale(),
                  {
                    month: "long",
                    year: "numeric",
                  },
                )}
              </span>
            </Show>
            <button
              onClick={clearAllFilters}
              class="text-xs text-accent hover:underline"
            >
              {t("notepad.clear_filter")}
            </button>
          </div>
        </Show>
      </div>
    </>
  );
}
