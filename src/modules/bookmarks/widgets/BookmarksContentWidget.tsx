import { For, Show, createSignal, createMemo } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import {
  fetchAllBookmarks,
  deleteBookmark,
  updateBookmark,
  saveFolder,
  deleteFolder,
  reorderBookmarks,
  type BookmarkMenu,
  type BookmarkItem,
} from "../api";
import { resetChatBookmarks } from "@/modules/chat/bookmarks";
import { MdOutlineBookmark_border, MdOutlineDelete, MdOutlineEdit, MdOutlineExpand_less, MdOutlineExpand_more, MdOutlineOpen_in_new } from "solid-icons/md";
import { Button, IconButton } from "@ui/Button";
import { Input, Select } from "@ui/Field";
import { Card, CardHeader } from "@ui/Card";
import { Badge } from "@ui/Badge";
import { Menu, MenuItem } from "@ui/Menu";
import { Skeleton } from "@ui/Skeleton";

export default function BookmarksContentWidget() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const [menus, { mutate, refetch }] = createQueryResource<BookmarkMenu[]>(
    "bookmarks", fetchAllBookmarks, { initialValue: [] });

  // Core renders these as two sections: your own folders, and the ones
  // bookmark_add() created from other people's posts (MENU_SYSTEM|MENU_BOOKMARK).
  const own = createMemo(() => (menus() ?? []).filter((m) => !m.system));
  const connections = createMemo(() => (menus() ?? []).filter((m) => m.system));
  const totalCount = () => (menus() ?? []).reduce((s, m) => s + m.items.length, 0);

  const [editing, setEditing] = createSignal<number | null>(null);
  const [editTitle, setEditTitle] = createSignal("");
  const [editUrl, setEditUrl] = createSignal("");
  const [editFolder, setEditFolder] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  const [renaming, setRenaming] = createSignal<number | null>(null);
  const [renameValue, setRenameValue] = createSignal("");
  const [confirmFolder, setConfirmFolder] = createSignal<number | null>(null);

  async function run(fn: () => Promise<unknown>) {
    if (busy()) return;
    setBusy(true);
    try {
      await fn();
      await refetch();
      // Chat keeps its own signal cache of the same rows.
      resetChatBookmarks();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.error_title"));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: BookmarkItem) {
    // Optimistic: the row is gone either way, and a failed delete is re-read by run().
    mutate((prev) =>
      (prev ?? [])
        .map((menu) => ({ ...menu, items: menu.items.filter((i) => i.id !== item.id) }))
        .filter((menu) => menu.items.length > 0));
    await run(() => deleteBookmark(item.id));
  }

  function startEdit(item: BookmarkItem, menu: BookmarkMenu) {
    setEditing(item.id);
    setEditTitle(item.title);
    setEditUrl(item.url);
    setEditFolder(menu.id);
  }

  async function saveEdit(item: BookmarkItem) {
    const title = editTitle().trim();
    const url = editUrl().trim();
    if (!url || !title) {
      toast.error(t("bookmarks.url_required") as string);
      return;
    }
    await run(() => updateBookmark(item.id, { title, url, menu_id: editFolder() }));
    setEditing(null);
  }

  async function renameFolder(menu: BookmarkMenu) {
    const name = renameValue().trim();
    if (!name) return;
    await run(async () => {
      await saveFolder({ menu_id: menu.id, name, desc: name });
      toast.success(t("bookmarks.folder_saved") as string);
    });
    setRenaming(null);
  }

  /** Swap one item with its neighbour and persist the whole folder's order. */
  async function nudge(menu: BookmarkMenu, index: number, delta: number) {
    const ids = menu.items.map((i) => i.id);
    const to = index + delta;
    if (to < 0 || to >= ids.length) return;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    await run(() => reorderBookmarks(menu.id, ids));
  }

  function visit(item: BookmarkItem) {
    // visit_url carries magic auth for links to known zot hubs (MENU_ITEM_ZID) —
    // following the raw link instead would land you there logged out.
    const url = item.visit_url || item.url;
    try {
      const u = new URL(url);
      if (u.origin === window.location.origin) {
        navigate(u.pathname + u.search);
        return;
      }
    } catch { /* fall through */ }
    window.open(url, "_blank", "noopener");
  }

  const folderOptions = () => own().map((m) => ({ id: m.id, label: m.label }));

  return (
    <div class="max-w-3xl mx-auto space-y-6">

      <Show when={menus.loading && totalCount() === 0}>
        <div class="hz-bm-section space-y-4" aria-hidden="true">
          <For each={[1, 2]}>{() => (
            <Card raised class="hz-bm-box overflow-hidden">
              <CardHeader class="hz-bm-head flex items-center gap-2">
                <span class="hz-bm-title"><Skeleton class="h-3.5 w-32" /></span>
              </CardHeader>
              <div class="hz-bm-list divide-y divide-rim">
                <For each={[1, 2, 3]}>{() => (
                  <div class="hz-bm-item px-4 py-3">
                    <div class="flex items-center gap-3">
                      <div class="flex-1 min-w-0 space-y-2">
                        <Skeleton class="h-3.5 w-48 max-w-full" />
                        <Skeleton class="h-3 w-64 max-w-full" />
                      </div>
                    </div>
                  </div>
                )}</For>
              </div>
            </Card>
          )}</For>
        </div>
      </Show>

      <Show when={!menus.loading && totalCount() === 0}>
        <div class="flex flex-col items-center gap-3 py-16 text-muted">
          <MdOutlineBookmark_border class="w-10 h-10 opacity-30" />
          <p class="text-sm font-medium">{t("bookmarks.no_bookmarks")}</p>
          <p class="text-xs text-center max-w-xs">{t("bookmarks.no_bookmarks_desc")}</p>
        </div>
      </Show>

      <For each={[
        { key: "own" as const, label: t("bookmarks.section_own"), menus: own() },
        { key: "conn" as const, label: t("bookmarks.section_connections"), menus: connections() },
      ]}>
        {(section) => (
          <Show when={section.menus.length > 0}>
            {/* hz-bm-*: hooks for overlay themes (gazette's "further reading" boxes). */}
            <section class="hz-bm-section space-y-4">
              {/* Only worth a heading once there is more than one section in play. */}
              <Show when={own().length > 0 && connections().length > 0}>
                <h2 class="hz-bm-sectitle text-xs font-semibold uppercase tracking-wide text-muted px-1">
                  {section.label}
                </h2>
              </Show>

              <For each={section.menus}>
                {(menu) => (
                  <Card raised class="hz-bm-box overflow-hidden">
                    <CardHeader class="hz-bm-head flex items-center gap-2">
                      <svg class="w-3.5 h-3.5 text-muted shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                          d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                      </svg>

                      <Show
                        when={renaming() === menu.id}
                        fallback={
                          <span class="hz-bm-title text-xs font-semibold text-txt truncate">
                            {menu.label || t("bookmarks.untitled_folder")}
                          </span>
                        }
                      >
                        <Input size="sm" class="min-w-0 flex-1" type="text" value={renameValue()} onInput={(e) => setRenameValue(e.currentTarget.value)} onKeyDown={(e) => {
                            if (e.key === "Enter") void renameFolder(menu);
                            if (e.key === "Escape") setRenaming(null);
                          }} />
                        <Button size="sm" onClick={() => void renameFolder(menu)} disabled={busy()}>
                          {t("bookmarks.save")}
                        </Button>
                      </Show>

                      <span class="hz-bm-count ml-auto text-xs text-muted tabular-nums">{menu.items.length}</span>

                      <Menu
                        label={t("post.more_actions")}
                        class="w-56"
                        onOpenChange={(open) => { if (!open) setConfirmFolder(null); }}
                      >
                        <MenuItem
                          icon={<MdOutlineEdit size={16} />}
                          onClick={() => { setRenaming(menu.id); setRenameValue(menu.label); }}
                        >
                          {t("bookmarks.rename_folder")}
                        </MenuItem>
                        {/* The first click only asks; the menu stays open for the second. */}
                        <MenuItem
                          danger
                          keepOpen={confirmFolder() !== menu.id}
                          icon={<MdOutlineDelete size={16} />}
                          onClick={() => {
                            if (confirmFolder() === menu.id) void run(() => deleteFolder(menu.id));
                            else setConfirmFolder(menu.id);
                          }}
                        >
                          {confirmFolder() === menu.id
                            ? t("bookmarks.delete_folder_confirm")
                            : t("bookmarks.delete_folder")}
                        </MenuItem>
                      </Menu>
                    </CardHeader>

                    <div class="hz-bm-list divide-y divide-rim">
                      <For each={menu.items}>
                        {(item, index) => (
                          <div class="hz-item hz-bm-item px-4 py-3 hover:bg-elevated group transition-colors">
                            <Show
                              when={editing() === item.id}
                              fallback={
                                <div class="flex items-center gap-3">
                                  <Show when={item.is_chat}>
                                    <Badge tone="accent" size="sm" class="shrink-0">
                                      {t("bookmarks.chat_badge")}
                                    </Badge>
                                  </Show>
                                  <Show when={item.private}>
                                    <Badge size="sm" class="shrink-0">
                                      {t("bookmarks.private_badge")}
                                    </Badge>
                                  </Show>

                                  <button
                                    class="flex-1 min-w-0 text-left hover:text-accent transition-colors"
                                    onClick={() => visit(item)}
                                  >
                                    <span class="hz-bm-link block text-sm text-txt truncate">{item.title}</span>
                                    <span class="hz-bm-url block text-[0.6875rem] text-muted truncate">{item.url}</span>
                                    <span class="hz-bm-domain hidden">{hostOf(item.url)}</span>
                                  </button>

                                  <div class="flex items-center gap-1 shrink-0">
                                    <IconButton
                                      label={t("bookmarks.edit") as string}
                                      data-key="item.edit"
                                      onClick={() => startEdit(item, menu)}
                                    >
                                      <MdOutlineEdit size={16} />
                                    </IconButton>
                                    <Menu label={t("post.more_actions")} class="w-44">
                                      <MenuItem icon={<MdOutlineOpen_in_new size={16} />} onClick={() => visit(item)}>
                                        {t("bookmarks.visit")}
                                      </MenuItem>
                                      <MenuItem
                                        icon={<MdOutlineExpand_less size={16} />}
                                        disabled={busy() || index() === 0}
                                        onClick={() => void nudge(menu, index(), -1)}
                                      >
                                        {t("bookmarks.move_up")}
                                      </MenuItem>
                                      <MenuItem
                                        icon={<MdOutlineExpand_more size={16} />}
                                        disabled={busy() || index() === menu.items.length - 1}
                                        onClick={() => void nudge(menu, index(), 1)}
                                      >
                                        {t("bookmarks.move_down")}
                                      </MenuItem>
                                      <MenuItem danger icon={<MdOutlineDelete size={16} />} onClick={() => void remove(item)}>
                                        {t("bookmarks.remove")}
                                      </MenuItem>
                                    </Menu>
                                  </div>
                                </div>
                              }
                            >
                              <div class="space-y-2">
                                <Input
                                  class="w-full"
                                  type="text"
                                  placeholder={t("bookmarks.field_title") as string}
                                  value={editTitle()}
                                  onInput={(e) => setEditTitle(e.currentTarget.value)}
                                />
                                <Input
                                  size="sm"
                                  class="w-full"
                                  type="url"
                                  placeholder={t("bookmarks.field_url") as string}
                                  value={editUrl()}
                                  onInput={(e) => setEditUrl(e.currentTarget.value)}
                                />
                                <div class="flex flex-wrap items-center gap-2">
                                  <Select
                                    size="sm"
                                    class="min-w-0 flex-1"
                                    value={String(editFolder())}
                                    onChange={(e) => setEditFolder(parseInt(e.currentTarget.value, 10))}
                                  >
                                    {/* A connections' folder is a valid destination too — it is
                                        still your own menu, just one the server named. */}
                                    <For each={[...folderOptions(), ...connections().map((m) => ({ id: m.id, label: m.label }))]}>
                                      {(f) => <option value={String(f.id)}>{f.label}</option>}
                                    </For>
                                  </Select>
                                  <Button size="sm" onClick={() => void saveEdit(item)} disabled={busy()}>
                                    {busy() ? t("bookmarks.saving") : t("bookmarks.save")}
                                  </Button>
                                  <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                                    {t("bookmarks.cancel")}
                                  </Button>
                                </div>
                              </div>
                            </Show>
                          </div>
                        )}
                      </For>
                    </div>
                  </Card>
                )}
              </For>
            </section>
          </Show>
        )}
      </For>
    </div>
  );
}

/** The bare host of a bookmark URL (an overlay theme shows it instead of the URL). */
function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}
