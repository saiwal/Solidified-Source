import type { JSX } from "@solidjs/web";
import { createEffect, For, Show, onSettled, untrack, createOptimistic, action, Loading } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { storageSet } from "@utsukta/spa-core/lib/storage";
import { channelKey } from "@utsukta/spa-core/store/auth-store";
import type { SavedDraft } from "../store/createComposerStore";
import { listServerDrafts, deleteServerDraft, draftsVersion } from "../api/drafts";
import { MdFillDelete, MdOutlineDescription, MdOutlineRefresh } from "solid-icons/md";
import { IconButton } from "@ui/Button";
import { ListRow } from "@ui/ListRow";
import { Skeleton } from "@ui/Skeleton";
import { WidgetShell } from "@ui/WidgetShell";
import ListTime from "@/shared/views/ListTime";

// Shared list UI behind the per-module drafts widgets (articles, webpages,
// wiki, …) — one card with header/skeleton/empty-state/list chrome, fetching
// and deleting drafts of a single scope-type prefix. Each module supplies the
// bits that differ: labels, badge styling/text, which entries are safely
// resumable, and what "load" means for its own composer (open a modal,
// navigate to a routed editor, …).

export type DraftEntry = { scope: string; draft: SavedDraft };

export interface DraftsWidgetApi {
  reload: () => Promise<void>;
}

export interface DraftsWidgetBaseProps {
  /** Scope prefix before the first ":" — also the `listServerDrafts` type
   *  filter. Comma-separated for several at once (the HQ widget lists all). */
  scopeType: string;
  title: string;
  emptyText: string;
  refreshTitle: string;
  deleteTitle: string;
  emptyDraftText: string;
  /** What kind of draft it is ("Edit", a wiki's name…): a badge on the second line. */
  badgeLabel: (scope: string) => string;
  /** For a list of several types: an icon in front instead, named by `badgeLabel`. */
  kindIcon?: (scope: string) => JSX.Element;
  /** Defaults to always-loadable when omitted */
  isLoadable?: (scope: string) => boolean;
  /** Called (after the pending-draft key is written) when a loadable entry is clicked */
  onLoad: (entry: DraftEntry) => void | Promise<void>;
  /** Escape hatch so a caller that owns a modal can force a refetch after saving */
  apiRef?: (api: DraftsWidgetApi) => void;
}

const SkeletonRow = () => (
  <div aria-hidden="true">
    <ListRow title={<Skeleton tone="overlay" class="h-3.5 w-2/3" />} subtitle={<Skeleton tone="overlay" class="h-3 w-4/5" />} />
  </div>
);

export default function DraftsWidgetBase(props: DraftsWidgetBaseProps) {
  // Cached per scope: a remount (leaving HQ and coming back) or a reload shows
  // the list it already has and revalidates behind it — the skeleton is for
  // the very first load only.
  const [data, { refetch, pending }] = createAsyncResource(
    "drafts",
    () => props.scopeType,
    async (scopeType): Promise<DraftEntry[]> => {
      const types = scopeType.split(",");
      const results = (await listServerDrafts(scopeType))
        .filter((sd) => types.includes(sd.scope.split(":")[0]))
        .map((sd) => ({ scope: sd.scope, draft: { ...sd, id: sd.serverMid } }));
      results.sort((a, b) => b.draft.updated - a.draft.updated);
      return results;
    },
    // Drafts are saved from composers that never invalidate this.
    { staleTime: 0 },
  );
  // The fetched list, with a delete shown at once; a failed delete puts the
  // draft back.
  const [entries, setEntries] = createOptimistic((): DraftEntry[] => data() ?? []);
  const loadAll = () => refetch();

  const loadable = (scope: string) => (props.isLoadable ? props.isLoadable(scope) : true);

  const apiRef = untrack(() => props.apiRef);
  onSettled(() => { apiRef?.({ reload: loadAll }); });

  // A draft deleted elsewhere (e.g. published from a routed composer that
  // navigated here, leaving this widget mounted) still needs to drop off
  // this list — refetch whenever any draft is deleted server-side.
  createEffect(draftsVersion, () => { void loadAll(); }, { defer: true });

  const deleteDraft = action(function* (scope: string, id: string) {
    setEntries((list) => list.filter((e) => !(e.scope === scope && e.draft.id === id)));
    try {
      yield deleteServerDraft(id); // id === serverMid for server-only drafts
    } catch {
      return;
    }
    yield refetch();
  });

  async function handleLoad(entry: DraftEntry) {
    await storageSet(channelKey(`pending-draft:${entry.scope}`), entry.draft);
    await props.onLoad(entry);
  }

  return (
    <WidgetShell
      class="flex flex-col"
      icon={<MdOutlineDescription class="w-4 h-4" />}
      title={props.title}
      actions={
        <>
          <Loading>
            <Show when={entries().length > 0}>
              <span class="text-xs text-muted tabular-nums">{entries().length}</span>
            </Show>
          </Loading>
          <IconButton
            label={props.refreshTitle}
            size="sm"
            onClick={() => void loadAll()}
            disabled={pending()}
          >
            <MdOutlineRefresh class={["w-3.5 h-3.5", { "animate-spin": pending() }]} />
          </IconButton>
        </>
      }
    >

      <AsyncBoundary fallback={<For each={[1, 2]}>{() => <SkeletonRow />}</For>}>
      {/* Empty state */}
      <Show when={entries().length === 0}>
        <div class="px-(--ws-px) py-6 flex flex-col items-center gap-2 text-muted">
          <MdOutlineDescription class="w-8 h-8 opacity-30" />
          <span class="text-xs">{props.emptyText}</span>
        </div>
      </Show>

      {/* Draft list */}
      <Show when={entries().length > 0}>
        <ul class="divide-y divide-rim max-h-[26rem] overflow-y-auto [--row-px:var(--ws-px)]">
          <For each={entries()}>
            {(entry) => {
              const title = () => entry.draft.title;
              const preview = () => entry.draft.preview;
              const badge = () => !props.kindIcon && props.badgeLabel(entry.scope);
              // Most posts have no title: their text takes its place, over both
              // lines when nothing else needs the second.
              const second = () => badge() || title();
              return (
                <li>
                  <ListRow
                    class="hz-draft"
                    leading={props.kindIcon && (
                      <span class="block mt-0.5" role="img" aria-label={props.badgeLabel(entry.scope)} title={props.badgeLabel(entry.scope)}>
                        {props.kindIcon(entry.scope)}
                      </span>
                    )}
                    title={
                      <span class={`font-medium ${second() ? "block truncate" : "line-clamp-2 break-words"}`}>
                        {title() || preview() || <em class="font-normal text-muted">{props.emptyDraftText}</em>}
                      </span>
                    }
                    subtitle={second() && (
                      <span class="flex items-center gap-1.5">
                        <Show when={badge()}>
                          <span class="hz-draft-badge shrink-0 max-w-[50%] truncate text-[0.625rem] font-semibold px-1 rounded border border-rim bg-elevated text-txt leading-3.5 select-none">
                            {badge()}
                          </span>
                        </Show>
                        <Show when={title()}>
                          <span class="min-w-0 truncate">{preview() || <em>{props.emptyDraftText}</em>}</span>
                        </Show>
                      </span>
                    )}
                    time={<ListTime when={new Date(entry.draft.updated)} />}
                    onClick={loadable(entry.scope) ? () => void handleLoad(entry) : undefined}
                    actions={
                      <IconButton
                        label={props.deleteTitle}
                        variant="danger"
                        size="sm"
                        onClick={() => void deleteDraft(entry.scope, entry.draft.id)}
                      >
                        <MdFillDelete size={14} />
                      </IconButton>
                    }
                  />
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
      </AsyncBoundary>
    </WidgetShell>
  );
}
