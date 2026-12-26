import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import type { StreamAttachment } from "@utsukta/spa-core/types/post.types";
import { translate } from "@utsukta/spa-core/i18n";

export type Note = {
  id: number;
  mid: string;
  uuid: string;
  body: string;
  created: string;
  edited: string;
  mimetype: string;
  starred: boolean;
  categories: string[];
  attach: StreamAttachment[];
};

export type NotesResponse = {
  data: Note[];
  meta: {
    offset: number;
    limit: number;
    count: number;
    has_more: boolean;
  };
};

export type NoteFilters = {
  tag?: string;
  cat?: string;
  dbegin?: string;
  dend?: string;
  search?: string;
  starred?: boolean;
  /** One note by uuid (links from search and the graph). */
  note?: string;
};

export async function fetchNotes(
  start = 0,
  limit = 20,
  filters: NoteFilters = {},
): Promise<NotesResponse> {
  const params = new URLSearchParams({ start: String(start), limit: String(limit), order: "edited" });
  if (filters.tag) params.set("tag", filters.tag);
  if (filters.cat) params.set("cat", filters.cat);
  if (filters.dbegin) params.set("dbegin", filters.dbegin);
  if (filters.dend) params.set("dend", filters.dend);
  if (filters.search) params.set("search", filters.search);
  if (filters.starred) params.set("starred", "1");
  if (filters.note) params.set("note", filters.note);
  const res = await apiFetch(`/spa/notes?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? translate("notepad.load_failed"));
  }
  return res.json() as Promise<NotesResponse>;
}

export async function deleteNote(uuid: string): Promise<void> {
  const res = await apiFetch(`/spa/item/${uuid}/delete`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error ?? translate("ui.err_delete"));
  }
}

/** A note typed in the jot line (the full composer posts its own). */
export async function createNote(body: string, mimetype: string, category: string): Promise<void> {
  const res = await apiFetch("/spa/notes", {
    method: "POST",
    body: JSON.stringify({ body, mimetype, category }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? translate("ui.err_save"));
  }
}

export async function starNote(uuid: string, starred: boolean): Promise<void> {
  const res = await apiFetch(`/spa/item/${uuid}/star`, {
    method: "POST",
    body: JSON.stringify({ starred }),
  });
  const json = await res.json().catch(() => null);
  // Item.php can answer 200 with a top-level error.
  if (!res.ok || json?.error) throw new Error(json?.error?.message ?? json?.error ?? translate("ui.err_save"));
}
