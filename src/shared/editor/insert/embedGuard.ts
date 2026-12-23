// Before publishing: does an embed show something to people who can't see the
// original? The server compares the audiences (Api/EmbedAudience.php); this
// asks the author and rewrites the tokens in the submitted body. The dialog is
// EmbedGuardHost, mounted once in App.tsx.
import { createSignal } from "solid-js";
import { apiFetch, apiError } from "@utsukta/spa-core/lib/fetch";
import { linkInstead, markOwn } from "./embedTokens";

/** Who will read what's being published; `item` = the audience of that item (a reply, an edit). */
export type Audience =
  | { item: string }
  | { scope: "public" | "connections" | "me" | "custom"; allow_cid?: string[]; allow_gid?: string[]; deny_cid?: string[]; deny_gid?: string[] };

export interface RestrictedEmbed {
  id: number;
  title: string;
  url: string;
  audience: { scope: "me" | "connections" | "custom"; names: string[] };
  wider: boolean;
}
export interface GuardAsk {
  embeds: RestrictedEmbed[];
  photos: number;
  answer: (a: "back" | "link" | "embed") => void;
}
const [guardAsk, setGuardAsk] = createSignal<GuardAsk | null>(null);
export { guardAsk, setGuardAsk };

const EMBED = /\[(?:share|card)=\d+\]/i;

/** The body to send, or null to go back to the editor. */
export async function guardEmbeds(body: string, audience: Audience): Promise<string | null> {
  const embeds = EMBED.test(body);
  if (!embeds && !body.includes("/photo/")) return body;

  let found: { embeds: RestrictedEmbed[]; photos: number };
  try {
    const res = await apiFetch("/spa/links/audience", { method: "POST", body: JSON.stringify({ body, audience }) });
    if (!res.ok) throw await apiError(res);
    found = (await res.json()).data;
  } catch (e) {
    // Photos check each viewer themselves; a copy doesn't, so don't guess.
    if (embeds) throw e;
    return body;
  }

  const wider = found.embeds.filter((e) => e.wider);
  if (wider.length || found.photos) {
    const a = await new Promise<"back" | "link" | "embed">((answer) => { setGuardAsk({ embeds: wider, photos: found.photos, answer }); });
    if (a === "back") return null;
    if (a === "link") body = linkInstead(body, wider);
  }
  return markOwn(body, found.embeds.map((e) => e.id));
}
