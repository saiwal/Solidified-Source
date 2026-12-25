// "Send in Matrix" in the Share dialog: pick a conversation, add a note, Send.
// ShareModal lazy-loads this, so the SDK comes only once the row is opened.
import { For, Show, createMemo, createSignal, onSettled } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import type { HubFile } from "@utsukta/spa-core/store/share";
import { Button } from "@ui/Button";
import { Field, Select, Textarea } from "@ui/Field";
import { Spinner } from "@ui/Spinner";
import { client, directRoomIds, resume, sdk, tick } from "./client";
import { sendAttachment } from "./media";
import { readHubFile } from "./hub-files";

/** `text` is what gets sent; with a `file`, a copy of that goes instead. */
export default function MatrixShare(props: { text: string; file?: HubFile; onSent: () => void }) {
  const { t } = useI18n();
  const [roomId, setRoomId] = createSignal("");
  const [note, setNote] = createSignal("");
  const [sending, setSending] = createSignal(false);
  const failed = (e: unknown) => toast.error(t("matrix.send_failed", { error: (e as Error).message }) as string);
  onSettled(() => { void resume().catch(failed); });

  /** Where you may write, latest activity first; null until the first sync. */
  const rooms = createMemo(() => {
    tick();
    const c = client();
    if (!c?.isInitialSyncComplete()) return null;
    const direct = directRoomIds(c);
    const all = c.getRooms()
      .filter((r) => !r.isSpaceRoom() && r.maySendMessage())
      .sort((a, b) => b.getLastActiveTimestamp() - a.getLastActiveTimestamp());
    return { people: all.filter((r) => direct.has(r.roomId)), rooms: all.filter((r) => !direct.has(r.roomId)) };
  });
  const options = (list: sdk.Room[], label: (r: sdk.Room) => string) => (
    // `selected`: a room that changes group while you write gets a new option.
    <For each={list}>{(r) => <option value={r.roomId} selected={r.roomId === roomId()}>{label(r)}</option>}</For>
  );

  async function send(e: Event) {
    e.preventDefault();
    const c = client(), to = roomId(), file = props.file, onSent = props.onSent;
    const own = note().trim(), text = props.text;
    if (!c || !to || sending()) return;
    setSending(true);
    try {
      const say = (body: string) => c.sendMessage(to, { msgtype: "m.text", body } as never);
      if (file) {
        await sendAttachment(to, await readHubFile(file));
        if (own) await say(own);
      } else {
        await say([own, text].filter(Boolean).join("\n\n"));
      }
      toast.success(t("share.matrix_sent", { name: c.getRoom(to)?.name ?? "" }) as string);
      onSent();
    } catch (err) {
      failed(err);
    } finally {
      setSending(false);
    }
  }

  return (
    <form class="space-y-2 rounded-lg border border-rim p-3" onSubmit={send}>
      <Show when={rooms()} fallback={<p class="flex items-center gap-2 text-sm text-muted"><Spinner size="sm" />{t("matrix.connecting")}</p>}>
        <Field label={t("share.matrix_to")} hint={props.file ? t("share.matrix_copy") : undefined} size="sm">
          <Select class="w-full" required value={roomId()} onChange={(e) => setRoomId(e.currentTarget.value)}>
            <option value="">{t("share.matrix_pick")}</option>
            <Show when={rooms()!.people.length}>
              <optgroup label={t("matrix.filter_people") as string}>{options(rooms()!.people, (r) => `${r.name} (${r.guessDMUserId()})`)}</optgroup>
            </Show>
            <Show when={rooms()!.rooms.length}>
              <optgroup label={t("matrix.filter_rooms") as string}>{options(rooms()!.rooms, (r) => r.name)}</optgroup>
            </Show>
          </Select>
        </Field>
        <Field label={t("share.email_note")} size="sm">
          <Textarea class="w-full resize-y" rows={2} value={note()} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
        <Button size="sm" type="submit" disabled={sending() || !roomId()}>
          {sending() ? t("share.email_sending") : t("share.email_send")}
        </Button>
      </Show>
    </form>
  );
}
