import { For, Show, createSignal, untrack } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { fetchMyMenus } from "@utsukta/spa-core/lib/menus";
import { useQuery, useQueryClient } from "@utsukta/spa-core/lib/query";
import { createDragReorder } from "@utsukta/spa-core/lib/useDragReorder";
import { channelTabLabel } from "@utsukta/spa-core/lib/useNav";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import { getNavIcon } from "@/shared/views/NavItem";
import { Button } from "@ui/Button";
import { Menu, MenuItem } from "@ui/Menu";
import { Switch } from "@ui/Toggle";
import { ListRowSkeletons } from "@/shared/views/ui";
import { ErrorState } from "@ui/ErrorState";
import { MdFillAdd } from "solid-icons/md";
import ArrangeRow from "./ArrangeRow";
import LinkDialog, { menuUrl, type LinkFields } from "./LinkDialog";

interface ChannelTab {
  id: string;
  icon: string;
  shown: boolean;
  /** Both only on a link or a menu ("menu:<name>") the owner added. */
  name?: string;
  url?: string;
}

const isMenu = (tab: ChannelTab) => !!tab.url?.startsWith("menu:");

const KEY = ["settings", "channel-tabs"] as const;
const URL = "/spa/settings/channel-tabs";

async function request(init?: RequestInit): Promise<ChannelTab[]> {
  const res = await apiFetch(URL, init);
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? `${translate("ui.load_failed")} (${res.status})`);
  }
  return (await res.json()).data.tabs;
}

const post = (tabs: ChannelTab[]) => request({
  method: "POST",
  body: JSON.stringify({
    order: tabs.map((x) => x.id),
    hidden: tabs.filter((x) => !x.shown).map((x) => x.id),
    links: tabs.filter((x) => x.url).map(({ id, name, url }) => ({ id, name, url })),
  }),
});

/** What visitors find in the nav of your channel, and in what order. Your own
 *  nav is the other tab (OwnNav); the two don't affect each other. */
export default function VisitorTabs() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const query = useQuery(() => ({ queryKey: KEY, queryFn: () => request() }));
  const tabs = () => query.data ?? [];
  const name = (tab: ChannelTab) => tab.name ?? channelTabLabel(tab.id, t as (key: string) => string);

  // Shown at once; the hub's answer (or, after a failure, its list) follows.
  const save = async (next: ChannelTab[]) => {
    queryClient.setQueryData(KEY, next);
    try {
      await post(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.error_title"));
      void queryClient.invalidateQueries({ queryKey: KEY });
    }
  };

  const [menus] = createQueryResource("my-menus", fetchMyMenus);
  // Renamed or deleted since: visitors get no tab for it.
  const menuGone = (tab: ChannelTab) => isMenu(tab) && !!menus() && !menus()!.some((m) => menuUrl(m) === tab.url);

  const [linkForm, setLinkForm] = createSignal<{ tab?: ChannelTab; menu: boolean } | null>(null);
  // Not shown before the hub took the address; what it refuses, the form says.
  const saveLink = async (old: ChannelTab | undefined, fields: LinkFields, icon: string) => {
    const tab = { id: `l${Date.now().toString(36)}`, icon, shown: true, ...old, ...fields };
    queryClient.setQueryData(KEY, await post(old ? tabs().map((x) => (x.id === tab.id ? tab : x)) : [...tabs(), tab]));
  };
  const deleteLink = (tab: ChannelTab) => {
    if (confirm(t(isMenu(tab) ? "settings.menu_remove_confirm" : "settings.link_delete_confirm", { name: name(tab) }))) void save(tabs().filter((x) => x.id !== tab.id));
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
                <Show when={menuGone(tab())}>
                  <span class="text-xs text-warning-txt">{t("settings.menu_gone")}</span>
                </Show>
                <Show when={tab().url}>
                  <Menu label={t("layout.nav_item_options", { name: name(tab()) })} class="w-44">
                    <MenuItem disabled={isMenu(tab()) && !menus()} onClick={() => setLinkForm({ tab: tab(), menu: isMenu(tab()) })}>
                      {t(isMenu(tab()) ? "settings.menu_edit" : "settings.link_edit")}
                    </MenuItem>
                    <MenuItem danger onClick={() => deleteLink(tab())}>
                      {t(isMenu(tab()) ? "settings.menu_remove" : "settings.link_delete")}
                    </MenuItem>
                  </Menu>
                </Show>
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
        <div class="mt-3 flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" onClick={() => setLinkForm({ menu: false })}><MdFillAdd size={16} /> {t("settings.link_add")}</Button>
          <Button size="sm" variant="ghost" disabled={!menus()} onClick={() => setLinkForm({ menu: true })}><MdFillAdd size={16} /> {t("settings.menu_add")}</Button>
        </div>
        <p class="mt-3 px-1.5 text-xs leading-relaxed text-muted">{t("settings.tabs_note")}</p>
        <Show when={linkForm()}>
          {(form) => (
            <LinkDialog
              link={untrack(() => { const tab = form().tab; return tab && { name: tab.name!, url: tab.url! }; })}
              menus={untrack(() => (form().menu ? menus() : undefined))}
              note={t(form().menu ? "settings.menu_note" : "settings.link_tabs_note")}
              onSave={(fields) => saveLink(untrack(() => form().tab), fields, untrack(() => (form().menu ? "menu" : "link")))}
              onClose={() => setLinkForm(null)}
            />
          )}
        </Show>
      </Show>
    </Show>
  );
}
