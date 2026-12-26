// The notepad's left column: the jot line and one quiet row per note, grouped
// by when it was last touched.
import { createMemo, createSignal, For, Show, untrack } from "solid-js";
import { useLocation, useSearchParams } from "@solidjs/router";
import { MdFillStar, MdOutlineCheck, MdOutlineEdit_note, MdOutlineOpen_in_full } from "solid-icons/md";
import { isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import { IconButton } from "@ui/Button";
import { EmptyState } from "@ui/EmptyState";
import { ErrorState } from "@ui/ErrorState";
import { Input } from "@ui/Field";
import { LoadMore } from "@ui/LoadMore";
import { Skeleton } from "@ui/Skeleton";
import { createNote, type Note } from "../api";
import { noteDate, noteGroup } from "../group";
import { notePreview } from "../preview";
import { failed, hasMore, jot, loaded, loading, loadMoreNotes, notes, refreshNotes, setJot } from "../store";

function JotLine() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const [saving, setSaving] = createSignal(false);

  async function save() {
    const body = jot().trim();
    if (!body || saving()) return;
    setSaving(true);
    try {
      await createNote(
        body,
        isFeatureEnabled("markdown") ? "text/markdown" : "text/bbcode",
        String(searchParams.cat ?? ""),
      );
      setJot("");
      // Under one of these the new note may not be in the list you see.
      if (searchParams.tag || searchParams.search || searchParams.dbegin || searchParams.starred) {
        toast.success(t("notepad.quick_saved"));
      }
      await refreshNotes();
    } catch (e: any) {
      toast.error(e.message ?? t("ui.err_save"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      class="hz-note-jot flex items-center gap-1 px-4 py-3"
      onSubmit={(e) => { e.preventDefault(); void save(); }}
    >
      <Input
        class="flex-1 min-w-0"
        size="sm"
        enterkeyhint="done"
        value={jot()}
        onInput={(e) => setJot(e.currentTarget.value)}
        placeholder={t("notepad.jot_placeholder")}
        aria-label={t("notepad.jot_placeholder")}
      />
      <Show when={jot().trim()}>
        <IconButton type="submit" size="sm" label={t("notepad.save_btn")} disabled={saving()}>
          <MdOutlineCheck size={16} />
        </IconButton>
      </Show>
      <IconButton size="sm" label={t("notepad.jot_expand")} onClick={() => setSearchParams({ note: "new" })}>
        <MdOutlineOpen_in_full size={14} />
      </IconButton>
    </form>
  );
}

// Attachment titles are PHP-urlencoded; a stray % is just shown as it is.
function fileName(title: string): string {
  try { return decodeURIComponent(title.replace(/\+/g, " ")); } catch { return title; }
}

function NoteRow(props: { note: Note; current: boolean; heading?: string }) {
  const { t, locale } = useI18n();
  const location = useLocation();
  // A note is replaced, never mutated, so its row is rebuilt with it.
  const note = untrack(() => props.note);
  const preview = notePreview(note.body, note.mimetype);
  const title = () => preview.title || fileName(note.attach[0]?.title ?? "") || t("notepad.untitled");
  const when = () => {
    const d = noteDate(note.edited || note.created);
    return noteGroup(d) === "today"
      ? d.toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
  };
  // A link, so it opens in a new tab and Back returns to the list; the
  // filters stay in it.
  const href = () => {
    const q = new URLSearchParams(location.search);
    q.set("note", note.uuid);
    return `/notepad?${q}`;
  };

  return (
    <>
      <Show when={props.heading}>
        <h2 class="hz-note-group px-3 pt-4 pb-1 text-xs font-semibold text-muted">{props.heading}</h2>
      </Show>
      <a
        href={href()}
        data-note={note.uuid}
        // Not data-active or aria-current="page": the router writes those on
        // links itself, and to it every row is the same page.
        data-current={props.current ? "" : undefined}
        aria-current={props.current ? "true" : undefined}
        class={`hz-item hz-note-row block rounded-xl px-3 py-2 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
          props.current ? "bg-elevated/60" : "hover:bg-elevated/40"
        }`}
      >
        <span class="flex items-center gap-2">
          <span class={`hz-note-title flex-1 min-w-0 truncate text-sm font-medium ${props.current ? "text-accent-txt" : "text-txt"}`}>
            {title()}
          </span>
          <Show when={note.starred}>
            <MdFillStar size={13} class="shrink-0 text-accent-txt" aria-label={t("notepad.starred")} />
          </Show>
        </span>
        <span class="flex gap-2 text-xs text-muted">
          <span class="shrink-0 tabular-nums">{when()}</span>
          <span class="truncate">{preview.snippet}</span>
        </span>
      </a>
    </>
  );
}

export default function NoteList(props: { current: string | undefined; filtered: boolean }) {
  const { t, locale } = useI18n();

  const headings = createMemo(() => {
    const out: Record<string, string> = {};
    let last = "";
    for (const n of notes()) {
      const g = noteGroup(noteDate(n.edited || n.created));
      if (g === last) continue;
      last = g;
      const [y, m] = g.split("-").map(Number);
      out[n.uuid] = g === "today" ? t("notepad.today")
        : g === "week" ? t("notepad.previous_7_days")
        : new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: "long", year: "numeric" });
    }
    return out;
  });

  return (
    <>
      <JotLine />
      <Show when={!loaded() && !failed()}>
        <div class="px-4 py-3 space-y-5">
          <For each={[0, 1, 2, 3, 4]}>
            {() => (
              <div class="space-y-2">
                <Skeleton class="h-3 w-3/5" />
                <Skeleton class="h-2.5 w-full" />
              </div>
            )}
          </For>
        </div>
      </Show>

      <Show when={failed() && !notes().length}>
        <ErrorState message={t("notepad.load_failed")} retry={() => void loadMoreNotes()} retryLabel={t("ui.try_again")} />
      </Show>

      <Show when={loaded() && !failed() && !notes().length}>
        <EmptyState class="px-4 py-10" size="sm" icon={<MdOutlineEdit_note />}>
          {props.filtered ? t("notepad.no_notes_filtered") : t("notepad.no_notes")}
        </EmptyState>
      </Show>

      <nav
        aria-label={t("notepad.title")}
        class={`hz-note-list px-1 pb-3 space-y-0.5 transition-opacity ${loading() && loaded() ? "opacity-60" : ""}`}
      >
        <For each={notes()}>
          {(note) => <NoteRow note={note} current={note.uuid === props.current} heading={headings()[note.uuid]} />}
        </For>
        <LoadMore
          hasMore={hasMore()}
          loading={loading()}
          onClick={() => void loadMoreNotes()}
          label={t("notepad.load_more")}
        />
      </nav>
    </>
  );
}
