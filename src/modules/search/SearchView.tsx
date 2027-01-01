// /search — the Ctrl+K palette as a page: same /spa/find search, prefixes
// (@ people, # tag, ? help), filters and result rows, with the term and
// filters in the URL so a search can be linked or bookmarked. Core's hashtag
// links (/search?tag=x) and ?search=x land here as "#x" / "x", and the
// page writes its URL back in that shape.
import { createMemo, createSignal, Show, untrack } from "solid-js";
import { useLocation, useSearchParams } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useNav } from "@utsukta/spa-core/lib/useNav";
import { useSubjectNick } from "@utsukta/spa-core/store/site-config";
import { cardClass } from "@ui/Card";
import { SearchField } from "@ui/SearchField";
import { Spinner } from "@ui/Spinner";
import ResultList from "@/shared/views/search/ResultList";
import SearchFilters from "@/shared/views/search/SearchFilters";
import { contentEntries, loadJumpLabels, navEntries, prefixEntries, useJumpItems } from "@/shared/views/search/CommandPalette";
import {
  parseTerm, useContentSearch, usePrefixSearch, useSearchScope, type FindFilters, type FindType,
} from "@/shared/views/search/search";

const MODE_KEY = { "@": "people", "#": "tags", "?": "help" } as const;
const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function SearchView() {
  const { t, locale } = useI18n();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const scope = useSearchScope();
  // One-time seed from the URL; after that the page writes the URL, not the reverse.
  const seed = untrack(() => ({
    term: str(params.tag) ? `#${str(params.tag)}` : str(params.search),
    filters: {
      types: str(params.types).split(",").filter((ty): ty is FindType => scope.types().includes(ty as FindType)),
      tag: "", dbegin: str(params.dbegin), dend: str(params.dend),
    } as FindFilters,
  }));
  const [term, setTerm] = createSignal(seed.term);
  const [filters, setFilters] = createSignal(seed.filters);
  // Core's own URL shape: "#x" alone is ?tag=x, anything else ?search=.
  const sync = (q: string, f: FindFilters) => setParams({
    tag: /^#\S+$/.test(q.trim()) ? q.trim().slice(1) : undefined,
    search: q.trim() && !/^#\S+$/.test(q.trim()) ? q : undefined,
    types: f.types.join(",") || undefined, dbegin: f.dbegin || undefined, dend: f.dend || undefined,
  }, { replace: true });

  const jumpItems = useJumpItems(useNav(useSubjectNick()));
  void loadJumpLabels();
  const { results } = useContentSearch(term, filters, scope.canSearch, scope.channel);
  const prefix = usePrefixSearch(term, locale);
  const mode = () => parseTerm(term()).mode;

  const entries = createMemo(() => {
    const can = (path: string) => path !== location.pathname && jumpItems().some((i) => i.path === path);
    // Idle, the palette lists a few apps; a page with nothing typed stays empty.
    const navRows = mode() || !term().trim() ? [] : navEntries(jumpItems(), term(), t("layout.palette_jump"));
    return [
      ...navRows,
      ...prefixEntries(term(), prefix.people() ?? [], prefix.help() ?? [], t, can),
      ...contentEntries(results() ?? [], (r) => t(`layout.palette_type_${r.type}`)),
    ];
  });
  const loading = () => results.loading || prefix.loading();

  return (
    <div class="p-3 md:p-4">
      <div class={`${cardClass()} overflow-clip`}>
        <div class="p-3 space-y-3 border-b border-rim">
          <h1 class="hz-module-title text-lg font-semibold text-txt">{t("layout.search")}</h1>
          <SearchField
            value={term()}
            onInput={(v) => { setTerm(v); sync(v, filters()); }}
            label={t("layout.search")}
            clearLabel={t("layout.clear_search")}
            placeholder={scope.channel() ? t("layout.palette_placeholder_channel", { nick: scope.channel() }) : t("layout.palette_placeholder")}
            autofocus
          />
          <p class="text-xs text-muted">{t("layout.search_hint")}</p>
          <Show when={scope.canSearch() && !mode()}>
            <SearchFilters value={filters()} types={scope.types()}
              onChange={(f) => { setFilters(f); sync(term(), f); }} />
          </Show>
        </div>
        <ResultList entries={entries()} idPrefix="hz-search" onPick={() => {}} />
        <Show when={loading()}>
          <div class="flex items-center gap-2 px-4 py-3 text-sm text-muted"><Spinner size="sm" /> {t("layout.palette_searching")}</div>
        </Show>
        <Show when={!loading() && entries().length === 0 && term().trim()}>
          <p class="px-4 py-6 text-center text-sm text-muted">
            {mode() && !parseTerm(term()).q ? t(`layout.palette_prompt_${MODE_KEY[mode() as keyof typeof MODE_KEY]}`) : t("layout.palette_no_results")}
          </p>
        </Show>
      </div>
    </div>
  );
}
