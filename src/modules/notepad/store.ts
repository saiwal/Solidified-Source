import { createSignal, untrack } from "solid-js";
import { fetchNotes, deleteNote, starNote, type Note, type NoteFilters } from "./api";
import { createSyncSignal } from "@utsukta/spa-core/lib/syncSignal";
import { queryClient } from "@utsukta/spa-core/lib/query-client";
import { toast } from "@utsukta/spa-core/store/toast";
import { translate } from "@utsukta/spa-core/i18n";

const PAGE_SIZE = 20;
const MAX_PAGE = 50; // Notes.php caps limit here

// Sync: loads read these back in the step that set them.
const [notes, setNotes]     = createSyncSignal<Note[]>([]);
const [filters, setFilters] = createSyncSignal<NoteFilters>({});
const [loading, setLoading] = createSignal(false);
const [loaded, setLoaded]   = createSyncSignal(false);
const [failed, setFailed]   = createSignal(false);
const [hasMore, setHasMore] = createSignal(false);

// The ?note= one when the list doesn't hold it (a link from search or the
// graph, or a page not loaded yet); null = the server doesn't have it either.
const [linked, setLinked] = createSyncSignal<{ uuid: string; note: Note | null } | undefined>(undefined);

/** uuid of the note being edited in place. Kept while another note is open,
 *  so coming back finds the unfinished edit. */
const [editing, setEditing] = createSignal<string | null>(null);
/** What's typed in the jot line; also seeds the full editor. */
const [jot, setJot] = createSignal("");

export { notes, loading, loaded, failed, hasMore, linked, editing, setEditing, jot, setJot };

// A slow answer to an earlier filter must not land over a later one.
let seq = 0;

// untrack: called from effects and handlers, which only want the values now.
const load = (start: number, limit: number, replace: boolean) => untrack(() => loadNow(start, limit, replace));

async function loadNow(start: number, limit: number, replace: boolean) {
  const mine = ++seq;
  setLoading(true);
  try {
    const res = await fetchNotes(start, limit, filters());
    if (mine !== seq) return;
    const items = res.data ?? [];
    const have = new Set(replace ? [] : notes().map((n) => n.uuid));
    setNotes(replace ? items : [...notes(), ...items.filter((n) => !have.has(n.uuid))]);
    setHasMore(res.meta?.has_more ?? false);
    setFailed(false);
    setLoaded(true);
  } catch (e: any) {
    if (mine !== seq) return;
    setFailed(true);
    toast.error(e.message ?? translate("notepad.load_failed"));
  } finally {
    if (mine === seq) setLoading(false);
  }
}

/** A new filter: page one. The old list stays up (dimmed) until it lands. */
export function loadNotes(next: NoteFilters) {
  setFilters(next);
  return load(0, PAGE_SIZE, true);
}

export const loadMoreNotes = () => load(notes().length, PAGE_SIZE, false);

/** Something was saved: reload what's on screen without losing the place. */
export async function refreshNotes() {
  void queryClient.invalidateQueries({ queryKey: ["composer-categories"] });
  if (!loaded()) return; // saved from another page; /notepad loads on open
  const open = linked();
  await Promise.all([
    load(0, Math.min(MAX_PAGE, Math.max(PAGE_SIZE, notes().length)), true),
    open && fetchLinked(open.uuid),
  ]);
}

export async function fetchLinked(uuid: string) {
  try {
    const res = await fetchNotes(0, 1, { note: uuid });
    setLinked({ uuid, note: res.data?.[0] ?? null });
  } catch (e: any) {
    setLinked({ uuid, note: null });
    toast.error(e.message ?? translate("notepad.load_failed"));
  }
}

function patch(uuid: string, change: Partial<Note>) {
  setNotes(notes().map((n) => (n.uuid === uuid ? { ...n, ...change } : n)));
  const l = linked();
  if (l?.note && l.uuid === uuid) setLinked({ uuid, note: { ...l.note, ...change } });
}

export async function toggleStar(note: Note) {
  const starred = !note.starred;
  patch(note.uuid, { starred });
  try {
    await starNote(note.uuid, starred);
  } catch (e: any) {
    patch(note.uuid, { starred: !starred });
    toast.error(e.message ?? translate("ui.err_save"));
  }
}

export async function removeNote(note: Note) {
  const prev = notes();
  setNotes(prev.filter((n) => n.uuid !== note.uuid));
  if (linked()?.uuid === note.uuid) setLinked(undefined);
  try {
    await deleteNote(note.uuid);
    void queryClient.invalidateQueries({ queryKey: ["composer-categories"] });
  } catch (e: any) {
    setNotes(prev);
    toast.error(e.message ?? translate("ui.err_delete"));
  }
}
