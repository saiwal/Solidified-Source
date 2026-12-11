import { createSignal, For, Show } from "solid-js";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { canCreate, loadWikis, resetWikis } from "../store";
import { createWiki, WIKI_MIME_TYPES, WIKI_MIME_LABEL, type WikiMimeType } from "../api";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageOwnerName } from "@/shared/lib/pageOwnerName";
import AclPicker, { entryKey, type AclMode, type AclEntry } from "@/shared/editor/components/AclPicker";
import { useIsWikiList } from "../lib/isWikiList";
import { MdOutlineAdd, MdOutlineClose } from "solid-icons/md";
import { Button } from "@ui/Button";
import { Field, Input, Select } from "@ui/Field";
import { cardClass } from "@ui/Card";
import PageActions from "@/shared/views/layout/PageActions";

export default function WikiHeaderWidget() {
  const nick = usePageNick();
  const { t } = useI18n();
  const owner = usePageOwnerName();
  const isList = useIsWikiList();

  const [creating, setCreating] = createSignal(false);
  const [newName, setNewName]   = createSignal("");
  const [busy, setBusy]         = createSignal(false);
  // Wiki content format + whether pages may deviate from it (iconfig
  // wiki/mimeType + wiki/typelock). Core defaults new wikis to markdown
  // (Mod_Wiki.php:221 lists it first); the SPA has always created bbcode,
  // so keep that as the default and let the user change it.
  const [newMime, setNewMime]   = createSignal<WikiMimeType>("text/bbcode");
  const [typeLock, setTypeLock] = createSignal(false);
  const [postVisible, setPostVisible] = createSignal(false);

  const [createAclMode, setCreateAclMode]     = createSignal<AclMode>("public");
  const [createAllowKeys, setCreateAllowKeys] = createSignal<Set<string>>(new Set<string>());
  const [createDenyKeys, setCreateDenyKeys]   = createSignal<Set<string>>(new Set<string>());

  function toggleCreateEntry(entry: AclEntry, list: "allow" | "deny") {
    const key = entryKey(entry);
    if (list === "allow") {
      setCreateAllowKeys((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
      setCreateDenyKeys((prev) => { const n = new Set(prev); n.delete(key); return n; });
    } else {
      setCreateDenyKeys((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
      setCreateAllowKeys((prev) => { const n = new Set(prev); n.delete(key); return n; });
    }
  }

  function resetCreateForm() {
    setCreating(false);
    setNewName("");
    setNewMime("text/bbcode");
    setTypeLock(false);
    setPostVisible(false);
    setCreateAclMode("public");
    setCreateAllowKeys(new Set<string>());
    setCreateDenyKeys(new Set<string>());
  }

  async function handleCreate(e: Event) {
    e.preventDefault();
    if (!newName().trim()) return;
    setBusy(true);
    try {
      const mode = createAclMode();
      let allow_cid: string[] = [], allow_gid: string[] = [];
      let deny_cid: string[]  = [], deny_gid: string[]  = [];

      if (mode === "custom") {
        for (const key of createAllowKeys()) {
          const [type, ...rest] = key.split(":");
          const xid = rest.join(":");
          if (type === "c") allow_cid.push(xid);
          else if (type === "g") allow_gid.push(xid);
        }
        for (const key of createDenyKeys()) {
          const [type, ...rest] = key.split(":");
          const xid = rest.join(":");
          if (type === "c") deny_cid.push(xid);
          else if (type === "g") deny_gid.push(xid);
        }
      }

      const res = await createWiki(nick(), {
        name: newName().trim(),
        mime_type: newMime(),
        type_lock: typeLock(),
        post_visible: postVisible(),
        allow_cid, allow_gid, deny_cid, deny_gid,
        scope: mode === "me" ? "private" : undefined,
      });
      if (res.success) {
        resetCreateForm();
        resetWikis();
        loadWikis(nick());
      }
    } catch (err: any) {
      toast.error(err.message ?? t("wiki.error_creating"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Show when={isList()}>
      <div class="space-y-4 max-w-5xl mx-auto p-4 pb-0">
        <div class="flex items-center justify-between">
          <h1 class="hz-module-title text-xl font-semibold text-txt">{owner() === null ? t("wiki.title_mine") : t("wiki.title_of", { name: owner()! })}</h1>
          <PageActions actions={[
            {
              label: creating() ? t("wiki.cancel") : t("wiki.new_wiki"),
              icon: creating() ? MdOutlineClose : MdOutlineAdd,
              onClick: () => creating() ? resetCreateForm() : setCreating(true),
              show: canCreate(),
            },
          ]} />
        </div>

        {/* Create form */}
        <Show when={creating()}>
          <form
            class={`${cardClass()} p-4 space-y-3`}
            onSubmit={handleCreate}
          >
            <div class="space-y-1">
              <Field label={t("wiki.wiki_name_label")} size="sm">
                <Input
                class="w-full"
                type="text"
                placeholder={t("wiki.wiki_name_placeholder") as string}
                value={newName()}
                onInput={(e) => setNewName(e.currentTarget.value)}
                required
                />
              </Field>
            </div>
            <div class="space-y-1">
              <Field label={t("editor.format")} size="sm">
                <Select
                class="w-full"
                value={newMime()}
                onChange={(e) => setNewMime(e.currentTarget.value as WikiMimeType)}
                >
                <For each={WIKI_MIME_TYPES}>
                {(m) => <option value={m}>{t(WIKI_MIME_LABEL[m])}</option>}
                </For>
                </Select>
              </Field>
              <label class="flex items-center gap-2 text-xs text-muted pt-1">
                <input
                  type="checkbox"
                  checked={typeLock()}
                  onChange={(e) => setTypeLock(e.currentTarget.checked)}
                />
                {t("wiki.type_lock_label")}
              </label>
              <label class="flex items-center gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={postVisible()}
                  onChange={(e) => setPostVisible(e.currentTarget.checked)}
                />
                {t("wiki.post_visible_label")}
              </label>
            </div>

            <div class="space-y-1">
              <label class="text-xs text-muted font-medium">{t("wiki.privacy")}</label>
              <AclPicker
                mode={createAclMode()}
                onModeChange={setCreateAclMode}
                allowEntries={createAllowKeys()}
                denyEntries={createDenyKeys()}
                onToggle={toggleCreateEntry}
                onClear={() => { setCreateAllowKeys(new Set<string>()); setCreateDenyKeys(new Set<string>()); }}
              />
            </div>
            <Button type="submit" disabled={busy()}>
              {busy() ? t("wiki.creating") : t("wiki.create_wiki")}
            </Button>
          </form>
        </Show>
      </div>
    </Show>
  );
}
