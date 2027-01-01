import { For, Show, createSignal, untrack } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useQuery, useQueryClient } from "@utsukta/spa-core/lib/query";
import { createDragReorder } from "@utsukta/spa-core/lib/useDragReorder";
import { channelTabLabel } from "@utsukta/spa-core/lib/useNav";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import { getNavIcon } from "@/shared/views/NavItem";
import { Switch } from "@ui/Toggle";
import { ListRowSkeletons } from "@/shared/views/ui";
import { ErrorState } from "@ui/ErrorState";
import ArrangeRow from "./ArrangeRow";

interface ChannelTab {
  id: string;
  icon: string;
  shown: boolean;
}

const KEY = ["settings", "channel-tabs"] as const;
const URL = "/spa/settings/channel-tabs";

async function request(init?: RequestInit): Promise<ChannelTab[]> {
  const res = await apiFetch(URL, init);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data.tabs;
}

/** What visitors find in the nav of your channel, and in what order. Your own
 *  nav is the other tab (OwnNav); the two don't affect each other. */
export default function VisitorTabs() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const query = useQuery(() => ({ queryKey: KEY, queryFn: () => request() }));
  const tabs = () => query.data ?? [];
  const name = (tab: ChannelTab) => channelTabLabel(tab.id, t as (key: string) => string);

  // Shown at once; the hub's answer (or, after a failure, its list) follows.
  const save = async (next: ChannelTab[]) => {
    queryClient.setQueryData(KEY, next);
    try {
      await request({
        method: "POST",
        body: JSON.stringify({ order: next.map((x) => x.id), hidden: next.filter((x) => !x.shown).map((x) => x.id) }),
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.error_title"));
      void queryClient.invalidateQueries({ queryKey: KEY });
    }
  };

  const reorder = (ids: string[]) => save(ids.map((id) => tabs().find((x) => x.id === id)!));
  const drag = createDragReorder(tabs, (x) => x.id, (ids) => void reorder(ids));

  const [moved, setMoved] = createSignal("");
  const step = (tab: ChannelTab, by: -1 | 1) => {
    const ids = tabs().map((x) => x.id);
    const from = ids.indexOf(tab.id), to = from + by;
    if (to < 0 || to >= ids.length) return false;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void reorder(ids);
    setMoved(t("settings.tabs_moved", { name: name(tab), n: to + 1, total: ids.length }));
    return true;
  };

  return (
    <Show when={!query.isError} fallback={<ErrorState message={t("ui.load_failed")} retry={() => void query.refetch()} retryLabel={t("ui.retry")} />}>
      <Show when={query.data} fallback={<ListRowSkeletons count={8} />}>
        <p class="mb-3 px-1.5 text-xs leading-relaxed text-muted">{t("settings.desc_channel_tabs")}</p>
        <ul class="space-y-0.5">
          <For each={drag.displayItems()} keyed={(tab) => tab.id}>
            {(tab) => (
              <ArrangeRow
                // One-time read: the row is keyed by this id.
                ref={untrack(() => drag.registerRef(tab().id))}
                name={name(tab())}
                icon={getNavIcon(tab().icon, 18)}
                off={!tab().shown}
                dragging={drag.draggingKey() === tab().id}
                onGrab={() => drag.beginDrag(tab())}
                onStep={(by) => step(tab(), by)}
              >
                <Show
                  when={tab().id !== "stream"}
                  fallback={<span class="pr-1 text-xs text-muted">{t("settings.tabs_always")}</span>}
                >
                  <Switch
                    checked={tab().shown}
                    label={t("settings.tabs_show", { name: name(tab()) })}
                    onChange={(on) => void save(tabs().map((x) => (x.id === tab().id ? { ...x, shown: on } : x)))}
                  />
                </Show>
              </ArrangeRow>
            )}
          </For>
        </ul>
        <p class="sr-only" aria-live="polite">{moved()}</p>
        <p class="mt-3 px-1.5 text-xs leading-relaxed text-muted">{t("settings.tabs_note")}</p>
      </Show>
    </Show>
  );
}
