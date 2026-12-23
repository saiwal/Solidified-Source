// What the Insert picker offers; apart from the modal, which the toolbar loads lazily.
import { isAppInstalled } from "@utsukta/spa-core/module-registry";

export type InsertKind = "article" | "card" | "webpage" | "wiki" | "post" | "album" | "list";
export interface OwnItem {
  type: Exclude<InsertKind, "album" | "list">;
  id: string;
  iid: number;
  title: string;
  snippet: string;
  url: string;
  created: string;
  private: boolean;
  embeddable: boolean;
  has_summary: boolean;
}

const APP: Partial<Record<InsertKind, string>> = { article: "/articles/", card: "/cards/", webpage: "/webpages/", wiki: "/wiki/" };
const KINDS: InsertKind[] = ["article", "card", "webpage", "wiki", "post", "album"];

/** The kinds this channel can have. */
export function insertKinds(apps: Parameters<typeof isAppInstalled>[0]): InsertKind[] {
  return KINDS.filter((k) => !APP[k] || isAppInstalled(apps, APP[k]!));
}
