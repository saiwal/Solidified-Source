import { createSignal, Show, For, onSettled } from "solid-js";
import {
  entries, loading, loadingMore, hasMore, total,
  loadDirectory, loadMoreDirectory, resetDirectory,
} from "../../people/store";
import DirectoryCard from "../DirectoryCard";
import { CardGridSkeleton, DIR_GRID, Section } from "../Section";
import DirectoryEntryModal from "../DirectoryEntryModal";
import type { DirectoryEntry } from "../../people/api";
import { currentLocale, useI18n } from "@utsukta/spa-core/i18n";
import CardShell from "@/shared/stream/CardShell";
import { LoadMore } from "@ui/LoadMore";
import { EmptyState } from "@ui/EmptyState";

export default function SuggestSection() {
  const { t } = useI18n();
  const [selected, setSelected] = createSignal<DirectoryEntry | null>(null);

  onSettled(() => {
    resetDirectory();
    loadDirectory({ suggest: 1 });
  });

  return (
    <Section
      panel={false}
      title={t("directory.suggestions")}
      description={
        <Show when={!loading() && total() > 0}>
          <span class="tabular-nums">{total().toLocaleString(currentLocale())}</span> {t("directory.suggestions_count")}
        </Show>
      }
    >
      <Show when={loading()}>
        <CardGridSkeleton count={12} />
      </Show>

      <Show when={!loading()}>
        <Show
          when={entries().length > 0}
          fallback={<EmptyState>{t("directory.no_suggestions")}</EmptyState>}
        >
          <div class={DIR_GRID}>
            <For each={entries()}>
              {(entry) => <CardShell uuid={entry.hash} class="grid"><DirectoryCard entry={entry} onSelect={setSelected} /></CardShell>}
            </For>
          </div>
        </Show>

        <LoadMore
          hasMore={hasMore() && !loadingMore()}
          loading={loadingMore()}
          label={t("directory.load_more")}
          onClick={loadMoreDirectory}
        />

        <Show when={loadingMore()}>
          <CardGridSkeleton count={6} />
        </Show>

        <Show when={!hasMore() && entries().length > 0}>
          <p class="py-4 text-center text-sm text-muted">{t("directory.end_of_results")}</p>
        </Show>
      </Show>

      <DirectoryEntryModal entry={selected()} onClose={() => setSelected(null)} />
    </Section>
  );
}
