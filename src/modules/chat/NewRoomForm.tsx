// src/modules/chat/NewRoomForm.tsx
// Create-a-chatroom form: shared by the chat page header and Messenger. The
// caller decides what "created" means (open a window, or select it inline).
import { Show, createSignal } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { createChatRoom } from "./store";
import AclPicker, { entryKey, aclModeToScope, type AclMode, type AclEntry } from "@/shared/editor/components/AclPicker";
import { Button } from "@ui/Button";
import { Field, Input } from "@ui/Field";
import { cardClass } from "@ui/Card";

export default function NewRoomForm(props: {
  nick: string;
  onCreated: (room: { id: number; name: string }) => void;
  onCancel: () => void;
  /** Inside a dialog: no card frame or heading of its own. */
  bare?: boolean;
}) {
  const { t } = useI18n();
  const auth = useAuth();

  const [newName, setNewName] = createSignal("");
  const [newExpire, setNewExpire] = createSignal(120);
  const [aclMode, setAclMode] = createSignal<AclMode>("public");
  const [allowEntries, setAllowEntries] = createSignal<Set<string>>(new Set<string>());
  const [denyEntries, setDenyEntries] = createSignal<Set<string>>(new Set<string>());
  const [creating, setCreating] = createSignal(false);
  const [formError, setFormError] = createSignal<string | null>(null);
  const [sendInvite, setSendInvite] = createSignal(true);

  function toggleEntry(entry: AclEntry, list: "allow" | "deny") {
    const key = entryKey(entry);
    const [getSet, setSet] = list === "allow"
      ? [allowEntries, setAllowEntries]
      : [denyEntries, setDenyEntries];
    const setOther = list === "allow" ? setDenyEntries : setAllowEntries;
    void getSet();
    setSet((prev) => { const next = new Set(prev); next.has(key) ? next.delete(key) : next.add(key); return next; });
    setOther((prev) => { const next = new Set(prev); next.delete(key); return next; });
  }

  function clearEntries() {
    setAllowEntries(new Set<string>());
    setDenyEntries(new Set<string>());
  }

  function splitEntries(entries: Set<string>): { cids: string[]; gids: string[] } {
    const cids: string[] = [];
    const gids: string[] = [];
    for (const key of entries) {
      const colon = key.indexOf(":");
      const type = key.slice(0, colon);
      const xid  = key.slice(colon + 1);
      if (type === "c") cids.push(xid);
      else if (type === "g") gids.push(xid);
    }
    return { cids, gids };
  }

  async function handleCreate(e: Event) {
    e.preventDefault();
    const name = newName().trim();
    if (!name) return;

    const { cids: allowCids, gids: allowGids } = splitEntries(allowEntries());
    const { cids: denyCids, gids: denyGids } = splitEntries(denyEntries());

    if (aclMode() === "custom" && allowCids.length === 0 && allowGids.length === 0) {
      setFormError(t("chat.private_select_hint") as string);
      return;
    }

    setCreating(true);
    setFormError(null);
    try {
      const room = await createChatRoom(props.nick, {
        name,
        expire: newExpire(),
        visibility: aclModeToScope(aclMode()),
        allow_cid: allowCids,
        allow_gid: allowGids,
        deny_cid: denyCids,
        deny_gid: denyGids,
      });
      if (sendInvite() && aclMode() === "custom" && allowCids.length > 0) {
        const uid = auth()?.uid;
        if (uid) {
          const roomUrl = `${window.location.origin}/chat/${props.nick}/${room.id}`;
          for (const xchan of allowCids) {
            const fd = new FormData();
            // #^ marks it a bookmark link (the room name becomes its title), so the
            // recipient can save it straight into their bookmarked rooms; zrl logs a
            // visitor from another hub in when they follow it.
            fd.append("body", t("chat.invited_message", { room: `#^[zrl=${roomUrl}]${name.replace(/[[\]]/g, "")}[/zrl]` }));
            fd.append("mimetype", "text/bbcode");
            fd.append("obj_type", "Note");
            fd.append("profile_uid", String(uid));
            fd.append("type", "wall");
            fd.append("contact_allow[]", xchan);
            fd.append("return", "");
            fetch("/item", { method: "POST", credentials: "include", redirect: "manual", body: fd })
              .catch(() => {});
          }
        }
      }
      props.onCreated(room);
    } catch (err: any) {
      setFormError(err.message ?? t("chat.create_failed"));
    } finally {
      setCreating(false);
    }
  }

  return (
    <form
      onSubmit={handleCreate}
      class={`${props.bare ? "" : cardClass()} p-4 space-y-4`}
    >
      <Show when={!props.bare}>
        <h2 class="text-sm font-medium text-txt">{t("chat.new_chatroom")}</h2>
      </Show>

      <Input
        class="w-full"
        type="text"
        placeholder={t("chat.room_name_placeholder") as string}
        value={newName()}
        onInput={(e) => setNewName(e.currentTarget.value)}
        required
      />

      <div class="flex items-center gap-2">
        <Field label={t("chat.expire_after")} size="sm">
          <Input
          class="w-24"
          type="number"
          min="0"
          max="10080"
          value={newExpire()}
          onInput={(e) => setNewExpire(parseInt(e.currentTarget.value) || 0)}
          />
        </Field>
        <span class="text-xs text-muted">{t("chat.minutes_never")}</span>
      </div>

      <div class="space-y-2">
        <p class="text-xs font-medium text-muted">{t("chat.visibility")}</p>
        <AclPicker
          mode={aclMode()}
          onModeChange={setAclMode}
          allowEntries={allowEntries()}
          denyEntries={denyEntries()}
          onToggle={toggleEntry}
          onClear={clearEntries}
        />
        <p class="text-[0.6875rem] text-muted">
          {aclMode() === "public" && t("chat.visibility_public")}
          {aclMode() === "connections" && t("chat.visibility_connections")}
          {aclMode() === "me" && t("chat.visibility_me")}
          {aclMode() === "custom" && t("chat.visibility_private")}
        </p>
      </div>

      <Show when={aclMode() === "custom"}>
        <label class="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={sendInvite()}
            onChange={(e) => setSendInvite(e.currentTarget.checked)}
            class="accent-accent w-3.5 h-3.5 cursor-pointer"
          />
          <span class="text-xs text-muted">{t("chat.notify_invited")}</span>
        </label>
      </Show>

      <Show when={formError()}>
        <p class="text-xs text-danger-txt">{formError()}</p>
      </Show>

      <div class="flex gap-2 justify-end pt-1">
        <Button variant="ghost" size="sm" onClick={props.onCancel}>
          {t("chat.cancel")}
        </Button>
        <Button size="sm" type="submit" disabled={creating()}>
          {creating() ? t("chat.creating") : t("chat.create")}
        </Button>
      </div>
    </form>
  );
}
