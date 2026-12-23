// The notepad's open page: one note to read, or the composer in its place.
import { createEffect, For, Show, untrack } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import {
  MdFillStar, MdOutlineArrow_back, MdOutlineDelete, MdOutlineEdit, MdOutlineOpen_in_new, MdOutlineStar_border,
} from "solid-icons/md";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useI18n } from "@utsukta/spa-core/i18n";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { renderBody } from "@utsukta/spa-core/lib/renderBody";
import { hydrateLatex } from "@utsukta/spa-core/lib/hydrateLatex";
import { hydrateMermaid } from "@utsukta/spa-core/lib/hydrateMermaid";
import { handleDecryptClick } from "@utsukta/spa-core/lib/decrypt-click";
import AttachmentList from "@/shared/stream/components/AttachmentList";
import NoteComposer from "@/shared/editor/composers/NoteComposer";
import { Button, IconButton } from "@ui/Button";
import { Chip } from "@ui/Chip";
import { Menu, MenuItem, MenuSeparator } from "@ui/Menu";
import type { Note } from "../api";
import { openNoteComposer } from "../compose";
import { noteDate } from "../group";
import { jot, refreshNotes, setEditing, setJot, toggleStar } from "../store";

export function BackToList() {
  const { t } = useI18n();
  const [, setSearchParams] = useSearchParams();
  return (
    <IconButton label={t("notepad.back")} class="-ml-2" onClick={() => setSearchParams({ note: undefined })}>
      <MdOutlineArrow_back size={18} />
    </IconButton>
  );
}

export function NoteReader(props: {
  note: Note;
  back: boolean;
  confirming: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
}) {
  const { t, locale } = useI18n();
  const auth = useAuth();
  const [, setSearchParams] = useSearchParams();
  let body: HTMLDivElement | undefined;

  createEffect(() => props.note.body, () => {
    if (body) { hydrateLatex(body); hydrateMermaid(body); }
  });

  const edited = () => props.note.edited || props.note.created;

  return (
    <article class="hz-note flex-1 px-4 sm:px-6 py-4 space-y-4">
      <header class="hz-note-head flex flex-wrap items-center gap-1">
        <Show when={props.back}><BackToList /></Show>
        <time
          class="hz-note-date text-xs text-muted mr-auto"
          datetime={noteDate(edited()).toISOString()}
          title={noteDate(edited()).toLocaleString(locale())}
        >
          {t("notepad.edited", { when: formatPostDate(edited().replace(" ", "T"), locale()) })}
        </time>
        <IconButton
          label={props.note.starred ? t("notepad.unstar") : t("notepad.star")}
          pressed={props.note.starred}
          onClick={() => void toggleStar(props.note)}
        >
          <Show when={props.note.starred} fallback={<MdOutlineStar_border size={18} />}>
            <MdFillStar size={18} />
          </Show>
        </IconButton>
        <IconButton label={t("notepad.edit")} onClick={props.onEdit}>
          <MdOutlineEdit size={18} />
        </IconButton>
        <Menu label={t("notepad.more")}>
          <MenuItem
            icon={<MdOutlineOpen_in_new size={16} />}
            onClick={() => openNoteComposer(auth()?.nick ?? "", t("notepad.edit_note"), props.note)}
          >
            {t("notepad.open_window")}
          </MenuItem>
          <MenuSeparator />
          <MenuItem danger icon={<MdOutlineDelete size={16} />} onClick={props.onAskDelete}>
            {t("notepad.delete")}
          </MenuItem>
        </Menu>
      </header>

      <Show when={props.confirming}>
        <div role="alert" class="flex flex-wrap items-center gap-2 rounded-xl bg-danger-muted px-3 py-2 text-sm text-danger-txt">
          <span class="mr-auto">{t("notepad.delete_confirm")}</span>
          <Button variant="ghost" size="sm" onClick={props.onCancelDelete}>{t("notepad.cancel")}</Button>
          <Button variant="danger" size="sm" onClick={props.onDelete}>{t("notepad.delete")}</Button>
        </div>
      </Show>

      <div
        ref={body}
        class="hz-note-body prose dark:prose-invert max-w-prose text-txt leading-relaxed break-words
               [&_a]:text-accent-txt [&_a]:no-underline [&_a:hover]:underline"
        innerHTML={renderBody(props.note.body, props.note.mimetype)}
        onClick={handleDecryptClick}
        // Double-click to edit, except on what has its own use for a click.
        onDblClick={(e) => {
          if (!(e.target as Element).closest("a, button, img, pre, summary, input, video, audio")) props.onEdit();
        }}
      />

      <Show when={props.note.attach.length > 0}>
        <AttachmentList attachments={props.note.attach} compact />
      </Show>

      <Show when={props.note.categories.length > 0}>
        <div class="hz-note-books flex flex-wrap gap-1.5">
          <For each={props.note.categories}>
            {(cat) => (
              <Chip
                size="sm"
                onClick={() => setSearchParams({
                  cat, note: undefined, tag: undefined, search: undefined,
                  starred: undefined, dbegin: undefined, dend: undefined,
                })}
              >
                {cat}
              </Chip>
            )}
          </For>
        </div>
      </Show>
    </article>
  );
}

/** The composer where the page was. No `note` = a new one. */
export function NoteEditor(props: { note?: Note; back: boolean }) {
  const { t } = useI18n();
  const auth = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  // What the edit starts from. A refresh behind it must not swap that, and a
  // new note starts with the jotted line and the open notebook.
  const note = untrack(() => props.note);
  const seed = untrack(() => ({ body: jot(), category: String(searchParams.cat ?? "") }));
  const close = () => {
    if (note) setEditing(null);
    else setSearchParams({ note: undefined });
  };

  return (
    <section class="hz-note-edit flex-1 min-h-0 flex flex-col p-1">
      <div class="flex items-center gap-1 shrink-0 px-3 pt-3">
        <Show when={props.back}><BackToList /></Show>
        <h2 class="text-sm font-semibold text-txt">{note ? t("notepad.edit_note") : t("notepad.new_note")}</h2>
      </div>
      <NoteComposer
        nick={auth()?.nick ?? ""}
        initial={note && { mid: note.mid, body: note.body, mimetype: note.mimetype, categories: note.categories }}
        seed={note ? undefined : seed}
        fill
        onSaved={() => {
          if (!note) setJot("");
          close();
          void refreshNotes();
        }}
        onCancel={close}
      />
    </section>
  );
}
