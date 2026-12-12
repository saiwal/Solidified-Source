import { createSignal, onSettled, Show, For, createEffect } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { MdOutlineEdit_note } from "solid-icons/md";
import { FiChevronDown, FiChevronUp } from "solid-icons/fi";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { useI18n } from "@utsukta/spa-core/i18n";
import { renderBody } from "@utsukta/spa-core/lib/renderBody";
import { hydrateLatex } from "@utsukta/spa-core/lib/hydrateLatex";
import { hydrateMermaid } from "@utsukta/spa-core/lib/hydrateMermaid";
import { handleDecryptClick } from "@utsukta/spa-core/lib/decrypt-click";
import AttachmentList from "@/shared/stream/components/AttachmentList";
import NoteComposer from "@/shared/editor/composers/NoteComposer";
import { notes, loading, hasMore, loadNotes, removeNote } from "../store";
import type { Note } from "../api";
import CardShell from "@/shared/stream/CardShell";
import { Button } from "@ui/Button";
import { Card } from "@ui/Card";

function fmtDate(iso: string, locale: string): string {
  return new Date(iso.replace(" ", "T") + "Z").toLocaleDateString(locale, {
    year: "numeric", month: "short", day: "numeric",
  });
}

function NoteCard(props: {
  note: Note;
  onEdit: () => void;
  onDelete: () => void;
  confirmingDelete: boolean;
  onCancelDelete: () => void;
}) {
  const { t, locale } = useI18n();
  const [, setSearchParams] = useSearchParams();

  let bodyRef: HTMLDivElement | undefined;
  const [expanded, setExpanded] = createSignal(false);
  const [overflowing, setOverflowing] = createSignal(false);

  const checkOverflow = () => {
    if (!bodyRef) return;
    // scrollHeight vs clientHeight only tells us something when clamped
    setOverflowing(bodyRef.scrollHeight > bodyRef.clientHeight + 1);
  };

  onSettled(() => {
    checkOverflow();
    // content may reflow after images/fonts load
    const ro = new ResizeObserver(() => checkOverflow());
    if (bodyRef) ro.observe(bodyRef);
    return () => ro.disconnect();
  });

  // re-check whenever the note body changes (e.g. after edit)
  createEffect(() => [props.note.body, expanded()] as const, ([, open]) => {
    if (!open) queueMicrotask(checkOverflow);
  });

  createEffect(() => props.note.body, () => {
    if (bodyRef) { hydrateLatex(bodyRef); hydrateMermaid(bodyRef); }
  });

  return (
    <Card class="hz-note p-4 space-y-3 group hover:border-rim-strong transition-colors">
      <div
        ref={bodyRef}
        class={`hz-note-body prose prose-sm dark:prose-invert max-w-none text-txt leading-relaxed
               [&_a]:text-accent [&_a]:no-underline [&_a:hover]:underline
               ${expanded() ? "" : "line-clamp-6"}`}
        innerHTML={renderBody(props.note.body, props.note.mimetype)}
        onClick={handleDecryptClick}
      />

      <Show when={props.note.categories?.length}>
        <div class="hz-note-books flex flex-wrap gap-1.5">
          <For each={props.note.categories}>
            {(cat) => (
              <Button variant="ghost" size="sm" onClick={() => setSearchParams({ cat, tag: undefined })}>
                {cat}
              </Button>
            )}
          </For>
        </div>
      </Show>

      <Show when={props.note.attach.length > 0}>
        <AttachmentList attachments={props.note.attach} compact />
      </Show>

      <Show when={overflowing() || expanded()}>
        <button
          onClick={() => setExpanded((v) => !v)}
          class="flex items-center gap-1 text-xs text-muted hover:text-txt transition-colors"
        >
          <Show
            when={expanded()}
            fallback={<><FiChevronDown class="text-sm" />{t("notepad.show_more")}</>}
          >
            <FiChevronUp class="text-sm" />
            {t("notepad.show_less")}
          </Show>
        </button>
      </Show>

      <div class="hz-note-foot flex items-center justify-between text-xs text-muted">
        <span class="hz-note-date">{fmtDate(props.note.edited || props.note.created, locale())}</span>

        <Show
          when={!props.confirmingDelete}
          fallback={
            <span class="inline-flex gap-2 items-center">
              <span>{t("notepad.delete_confirm")}</span>
              <Button variant="danger" size="sm" data-key="item.delete" onClick={props.onDelete}>
                {t("notepad.delete")}
              </Button>
              <Button variant="ghost" size="sm" onClick={props.onCancelDelete}>
                {t("notepad.cancel")}
              </Button>
            </span>
          }
        >
          <span class="inline-flex gap-2 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
            <Button variant="ghost" size="sm" data-key="item.edit" onClick={props.onEdit}>
              {t("notepad.edit")}
            </Button>
            <Button variant="danger" size="sm" data-key="item.delete" onClick={props.onDelete}>
              {t("notepad.delete")}
            </Button>
          </span>
        </Show>
      </div>
    </Card>
  );
}

export default function NotepadContentWidget() {
  const { t } = useI18n();
  const auth = useAuth();
  const role = useViewerRole();
  const [searchParams] = useSearchParams();

  const [editingNote, setEditingNote] = createSignal<Note | null>(null);
  let editorRef: HTMLDivElement | undefined;
  const [confirmMid, setConfirmMid] = createSignal<string | null>(null);

  const nick = () => auth()?.nick || "";
  const isOwner = () => role() === "owner";

  const activeTag    = () => String(searchParams.tag ?? "");
  const activeCat    = () => String(searchParams.cat ?? "");
  const activeDbegin = () => String(searchParams.dbegin ?? "");
  const activeSearch = () => String(searchParams.search ?? "");
  const activeNote   = () => String(searchParams.note ?? "");
  const hasFilters   = () => !!(activeTag() || activeCat() || activeDbegin() || activeSearch() || activeNote());

  createEffect(() => (!auth.loading && nick() ? {
        tag:    activeTag()    || undefined,
        cat:    activeCat()    || undefined,
        dbegin: activeDbegin() || undefined,
        dend:   String(searchParams.dend ?? "") || undefined,
        search: activeSearch() || undefined,
        note:   activeNote()   || undefined,
      } : null), (q) => {
    if (q) loadNotes(true, q);
  });

  return (
    <div class="max-w-3xl mx-auto space-y-6">
      <Show when={isOwner()}>
        <Show
          when={editingNote() === null}
          fallback={
            <div ref={editorRef} class="bg-surface border border-accent/30 rounded-xl p-4 scroll-mt-20">
              <NoteComposer
                nick={nick()}
                initial={{
                  mid:      editingNote()!.mid,
                  body:     editingNote()!.body,
                  mimetype: editingNote()!.mimetype,
                  categories: editingNote()!.categories ?? [],
                }}
                onSaved={() => { setEditingNote(null); loadNotes(true); }}
                onCancel={() => setEditingNote(null)}
              />
            </div>
          }
        >
          {/* hz-note*: hooks for overlay themes (gazette's reporter's notebook). */}
          <Card class="hz-note-pad p-4">
            <NoteComposer
              nick={nick()}
              onSaved={() => loadNotes(true)}
            />
          </Card>
        </Show>
      </Show>

      <Show when={loading() && notes().length === 0}>
        <div class="space-y-3">
          <For each={Array(3).fill(0)}>
            {() => (
              <div class="bg-surface border border-rim rounded-xl p-4 space-y-2 animate-pulse">
                <div class="h-3 bg-elevated rounded w-full" />
                <div class="h-3 bg-elevated rounded w-5/6" />
                <div class="h-3 bg-elevated rounded w-4/6" />
              </div>
            )}
          </For>
        </div>
      </Show>

      <Show when={!loading() && notes().length === 0}>
        <div class="text-center py-16 space-y-3 text-muted">
          <MdOutlineEdit_note class="text-3xl text-muted mx-auto" />
          <p class="text-sm">{hasFilters() ? t("notepad.no_notes_filtered") : t("notepad.no_notes")}</p>
          <Show when={isOwner() && !hasFilters()}>
            <p class="text-xs">{t("notepad.create_first")}</p>
          </Show>
        </div>
      </Show>

      <Show when={notes().length > 0}>
        <div class="hz-notes space-y-3">
          <For each={notes()}>
            {(note) => (<CardShell uuid={note.uuid}>
              <NoteCard
                note={note}
                onEdit={() => {
                  setConfirmMid(null);
                  setEditingNote(note);
                  // ref is assigned by the synchronous re-render above
                  editorRef?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                onDelete={() => {
                  if (confirmMid() === note.mid) {
                    setConfirmMid(null);
                    removeNote(note);
                  } else {
                    setConfirmMid(note.mid);
                  }
                }}
                confirmingDelete={confirmMid() === note.mid}
                onCancelDelete={() => setConfirmMid(null)}
              /></CardShell>
            )}
          </For>
        </div>

        <Show when={hasMore()}>
          <div class="flex justify-center">
            <Button variant="ghost" onClick={() => loadNotes(false)} disabled={loading()}>
              {loading() ? "…" : t("notepad.load_more")}
            </Button>
          </div>
        </Show>
      </Show>
    </div>
  );
}
