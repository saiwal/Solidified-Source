// src/modules/files/widgets/CloudBookmarksWidget.tsx
import { For, Show } from "solid-js";
import { MdOutlineBookmark_border, MdOutlineDelete } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useCloudBookmarks } from "../bookmarks";
import { IconButton } from "@ui/Button";
import { ListRow } from "@ui/ListRow";
import { WidgetShell } from "@ui/WidgetShell";

/** Bookmarks pointing into a /cloud/ — folders open in the file view, files preview.
 *  Renders nothing until there is at least one, so an empty sidebar slot (or one
 *  still loading) takes no space. */
export default function CloudBookmarksWidget() {
  const { t } = useI18n();
  const bm = useCloudBookmarks();

  // The path part, under the title, so two "Documents" can be told apart.
  const where = (path: string) => path.replace(/^\/cloud\//, "");

  return (
    <Show when={bm.enabled() && bm.list().length > 0}>
      <WidgetShell
        icon={<MdOutlineBookmark_border class="w-4 h-4 text-accent" />}
        title={t("files_mod.bookmarked_files")}
        actions={<span class="text-xs text-muted tabular-nums">{bm.list().length}</span>}
      >

        <ul class="divide-y divide-rim max-h-[26rem] overflow-y-auto [--row-px:var(--ws-px)]">
          <For each={bm.list()}>
            {(b) => (
              <li>
                <ListRow
                  href={b.path.split("/").map(encodeURIComponent).join("/")}
                  title={<span class="block truncate font-medium">{b.title}</span>}
                  subtitle={<span class="block truncate">{where(b.path)}</span>}
                  actions={
                    <IconButton
                      label={t("files_mod.unbookmark") as string}
                      variant="danger"
                      size="sm"
                      onClick={() => void bm.remove(b.id)}
                    >
                      <MdOutlineDelete class="w-3.5 h-3.5" />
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
