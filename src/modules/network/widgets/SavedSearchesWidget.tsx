import { For, Show, onSettled } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { MdFillBookmarks, MdFillDelete } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { savedSearches, loadSavedSearches, removeSavedSearch, type SavedSearch } from "../saved-searches";
import { applyNetwork } from "../store";
import { parseNetworkParams } from "../api";
import { IconButton } from "@ui/Button";
import { ListRow } from "@ui/ListRow";
import { WidgetShell } from "@ui/WidgetShell";

const ALL_PARAM_KEYS = [
  "order", "search", "tag", "lang", "star", "pf", "conv", "dm", "event",
  "dbegin", "dend", "cmin", "cmax", "cid", "gid", "xchan_label",
] as const;

const CLEAR_PARAMS = Object.fromEntries(ALL_PARAM_KEYS.map((k) => [k, undefined])) as Record<string, undefined>;

export default function SavedSearchesWidget() {
  const { t } = useI18n();
  const [, setSearchParams] = useSearchParams();

  onSettled(() => { void loadSavedSearches(); });

  function apply(s: SavedSearch) {
    setSearchParams({ ...CLEAR_PARAMS, ...s.params }, { replace: true });
    setTimeout(() => applyNetwork(parseNetworkParams(s.params)), 0);
  }

  return (
    <Show when={savedSearches().length > 0}>
      <WidgetShell
        icon={<MdFillBookmarks size={14} />}
        title={t("network.saved_searches")}
      >
        <ul class="divide-y divide-rim max-h-[26rem] overflow-y-auto [--row-px:var(--ws-px)]">
          <For each={savedSearches()}>
            {(s) => (
              <li>
                <ListRow
                  title={<span class="block truncate font-medium">{s.label}</span>}
                  onClick={() => apply(s)}
                  actions={
                    <IconButton
                      label={t("network.delete_saved_search")}
                      variant="danger"
                      size="sm"
                      onClick={() => void removeSavedSearch(s.id)}
                    >
                      <MdFillDelete size={14} />
                    </IconButton>
                  }
                />
              </li>
            )}
          </For>
        </ul>
      </WidgetShell>
    </Show>
  );
}
