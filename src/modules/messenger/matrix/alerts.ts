// New-message alerts. Whether a message alerts is up to your Matrix account's
// notification rules, so what you muted in Element is quiet here too. How it
// alerts is this browser's choice: the bell above the room list.
import * as sdk from "matrix-js-sdk";
import { ensureNamespaces, translate } from "@utsukta/spa-core/i18n";
import { currentNick } from "@utsukta/spa-core/store/auth-store";
import { alertNewMessage, chatNotifyMode } from "@/modules/chat/notify";
import { openMatrix } from "@/shared/views/modal-host";
import { matrixEnabled } from "../matrix-session";
import { isMessage, summary } from "./text";

/** One bell for all of Matrix, kept beside the chatrooms' (`<nick>:<room id>`). */
export const BELL = ["matrix", "*"] as const;

/** Its Timeline is on the page, and not in a minimized window. */
const onScreen = (roomId: string) =>
  [...document.querySelectorAll(`[data-matrix-room="${CSS.escape(roomId)}"]`)].some((el) => el.checkVisibility());

export function watchAlerts(c: sdk.MatrixClient): void {
  void ensureNamespaces(["matrix"]); // connected in the background, no view has loaded it

  // Not for the backlog after a page load or a lost connection: that's the badge's job.
  const live = () => c.getSyncState() === sdk.SyncState.Syncing;

  function ring(room: sdk.Room, title: string, body: string): void {
    const { roomId, name } = room;
    if (!matrixEnabled()) return; // the app was switched off while connected
    if (document.visibilityState === "visible" && document.hasFocus() && onScreen(roomId)) return;
    alertNewMessage(chatNotifyMode(...BELL), {
      title,
      body,
      tag: `matrix:${roomId}`,
      url: `/messenger/${currentNick()}/matrix/${encodeURIComponent(roomId)}`,
      onClick: () => { if (!onScreen(roomId)) openMatrix(roomId, name); },
    });
  }

  c.on(sdk.RoomEvent.Timeline, (ev, room, toStart, _removed, data) => {
    if (!room || toStart || !data.liveEvent || !live() || ev.getSender() === c.getUserId()) return;
    const consider = () => {
      // What it says, and whether it may alert, is known once it's decrypted;
      // the key can arrive after the message.
      if (ev.getType() === "m.room.encrypted" || ev.isDecryptionFailure()) return void ev.once(sdk.MatrixEventEvent.Decrypted, consider);
      if (!isMessage(ev) || !c.getPushActionsForEvent(ev, true)?.notify) return;
      const from = ev.sender?.name ?? ev.getSender() ?? "";
      ring(room, from === room.name ? from : `${from} · ${room.name}`, summary(ev).slice(0, 140));
    };
    consider();
  });

  c.on(sdk.RoomEvent.MyMembership, (room, membership) => {
    if (membership !== sdk.KnownMembership.Invite || !live()) return;
    // The SDK works out the room's name right after this event.
    queueMicrotask(() => {
      const invite = room.getMember(c.getSafeUserId())?.events.member;
      if (invite && c.getPushActionsForEvent(invite)?.notify) ring(room, room.name, translate("matrix.invited"));
    });
  });
}

/** Would an ordinary message here stay quiet? Asking the rules themselves covers
 *  every way an app may have written that down. */
export function isMuted(c: sdk.MatrixClient, roomId: string): boolean {
  const message = new sdk.MatrixEvent({ type: "m.room.message", room_id: roomId, sender: "@someone:else", content: { msgtype: "m.text", body: "" } });
  return !c.getPushActionsForEvent(message)?.notify;
}

/** Mute or unmute a room for the whole account, written the way Element does. */
export async function setMuted(c: sdk.MatrixClient, roomId: string, mute: boolean): Promise<void> {
  const { Override, RoomSpecific } = sdk.PushRuleKind;
  if (mute) {
    const conditions = [{ kind: sdk.ConditionKind.EventMatch, key: "room_id", pattern: roomId } as const];
    await c.addPushRule("global", Override, roomId, { conditions, actions: [] });
    return;
  }
  const { override = [], room = [] } = c.pushRules?.global ?? {};
  const quiet = (r: sdk.IPushRule) => !r.actions.includes(sdk.PushRuleActionName.Notify);
  const onlyHere = (r: sdk.IPushRule) => {
    const [only, more] = r.conditions ?? [];
    return !!only && !more && "key" in only && only.key === "room_id" && "pattern" in only && only.pattern === roomId;
  };
  // Muted outright, and Element's "mentions only".
  const muting = [
    ...override.filter((r) => onlyHere(r) && quiet(r)).map((r) => [Override, r.rule_id] as const),
    ...room.filter((r) => r.rule_id === roomId && quiet(r)).map((r) => [RoomSpecific, r.rule_id] as const),
  ];
  for (const [kind, id] of muting) await c.deletePushRule("global", kind, id);
  // Nothing about this room: the account is quiet everywhere, so make it an exception.
  if (!muting.length) await c.addPushRule("global", RoomSpecific, roomId, { actions: [sdk.PushRuleActionName.Notify] });
}
