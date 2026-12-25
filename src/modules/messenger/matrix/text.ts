// Pure helpers for text other people wrote: a message in one line, links in it,
// and the names of attachments. No DOM and only a type from the SDK, so
// text.test.ts runs in node.
import type { MatrixEvent } from "matrix-js-sdk";

const MESSAGES = new Set(["m.room.message", "m.room.encrypted", "m.sticker"]);
/** A message of its own: not a reaction, an edit or a deleted one. */
export const isMessage = (ev: Pick<MatrixEvent, "getType" | "getContent" | "isRedacted">): boolean =>
  MESSAGES.has(ev.getType()) && !ev.isRedacted() && ev.getContent()["m.relates_to"]?.rel_type !== "m.replace";

export const isAttachment = (type: string, msgtype: unknown): boolean =>
  type === "m.sticker" || ["m.image", "m.video", "m.audio", "m.file"].includes(String(msgtype));

export const replyTarget = (ev: Pick<MatrixEvent, "getContent">): string | undefined =>
  ev.getContent()["m.relates_to"]?.["m.in_reply_to"]?.event_id;
/** Body with the legacy "> <@user> quoted" reply fallback removed. */
export function plainBody(ev: Pick<MatrixEvent, "getContent">): string {
  const body = String(ev.getContent().body ?? "");
  return replyTarget(ev) ? body.replace(/^(?:>.*\n)+\n?/, "") : body;
}
/** A short plain-text line, for quoting a message or an alert about it. */
export function summary(ev: Pick<MatrixEvent, "getType" | "getContent">): string {
  const { msgtype, body } = ev.getContent();
  return isAttachment(ev.getType(), msgtype) ? `[${String(msgtype ?? "sticker").replace(/^m\./, "")}] ${body ?? ""}` : plainBody(ev);
}

const OPENER: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
const count = (s: string, c: string) => s.split(c).length - 1;

/** Drop what belongs to the sentence, not the address: closing punctuation, and
 *  brackets the address itself never opened. */
function trimUrl(url: string): string {
  // Counted once: recounting per character would let one long message hang the page.
  const spare: Record<string, number> = {};
  for (const c in OPENER) spare[c] = count(url, c) - count(url, OPENER[c]);
  let end = url.length;
  for (; end > 0; end--) {
    const c = url[end - 1];
    if (c in OPENER ? spare[c]-- <= 0 : !/[.,;:!?'’”…]/.test(c)) break;
  }
  return url.slice(0, end);
}

/** `text` cut into plain parts and links. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let at = 0;
  for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>"]+/gi)) {
    const url = trimUrl(m[0]);
    if (!URL.canParse(url)) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: url, href: url });
    at = m.index + url.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** An attachment's name, chosen by its sender, as a file name for the hub's
 *  cloud: no path, nothing hidden or reversed, not endless. A sticker is named
 *  "cat", so a missing image extension comes from the type. */
export function safeName(name: string, mime = ""): string {
  const clean = name.slice(0, 500)
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "") // text direction: shows "exe.png" for "gnp.exe"
    .replace(/[\\/<>:"|?*\p{Cc}]/gu, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  const [stem, ext] = splitExt(clean);
  const image = /^image\/(png|jpe?g|gif|webp|avif)$/.exec(mime)?.[1];
  return [...(stem || "file")].slice(0, 100).join("") + (ext || (image ? `.${image}` : ""));
}

/** `name`, or "name (1)" and so on when it's taken. Case and accents don't
 *  count, as in the hub's database. */
export function freeName(name: string, taken: string[]): string {
  const [stem, ext] = splitExt(name);
  let out = name;
  for (let n = 1; taken.some((x) => x.localeCompare(out, "en", { sensitivity: "base" }) === 0); n++) out = `${stem} (${n})${ext}`;
  return out;
}

const splitExt = (name: string) => /^(.*?)(\.\w{1,10})?$/s.exec(name)!.slice(1).map((s) => s ?? "");
