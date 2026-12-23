import { openComposer } from "@/shared/views/modal-host";
import { refreshNotes } from "./store";
import type { Note } from "./api";

/** New note, or edit `note`, in the composer window (dock / modal / page).
 *  The scope matches NoteComposer's own, so its draft is the same one. */
export function openNoteComposer(nick: string, title: string, note?: Note) {
  openComposer({
    kind: "note",
    scope: note ? `note:edit:${note.mid}` : "note:new",
    fresh: !note,
    title,
    props: {
      nick,
      initial: note && { mid: note.mid, body: note.body, mimetype: note.mimetype, categories: note.categories ?? [] },
      onSaved: () => void refreshNotes(),
    },
  });
}
