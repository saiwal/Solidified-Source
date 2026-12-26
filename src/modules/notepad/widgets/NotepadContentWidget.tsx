// The notepad: a list of notes beside the open one. ?note=<uuid> is the open
// note and ?note=new a blank page; with neither, a wide pane shows the first
// note and a narrow one shows just the list.
import { createEffect, createMemo, createSignal, onSettled, Show, untrack } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { MdFillStar, MdOutlineEdit_note } from "solid-icons/md";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useI18n } from "@utsukta/spa-core/i18n";
import { zenMode } from "@utsukta/spa-core/store/zen";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
import { fetchCategories } from "@/shared/stream/components/CategoryWidget";
import { composerEntries, restoreComposer } from "@/shared/views/modal-host";
import { Card } from "@ui/Card";
import { EmptyState } from "@ui/EmptyState";
import { Tabs } from "@ui/Tabs";
import type { Note } from "../api";
import { editing, fetchLinked, linked, loaded, loading, loadNotes, notes, removeNote, setEditing } from "../store";
import NoteList from "./NoteList";
import { BackToList, NoteEditor, NoteReader } from "./NotePage";

// Side by side from here. The pane's own width, not the window's: with both
// sidebars open a laptop leaves it narrow.
const SPLIT_PX = 640;

export default function NotepadContentWidget() {
  const { t } = useI18n();
  const auth = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  let root!: HTMLDivElement;
  let page: HTMLDivElement | undefined;

  // Measured, not a container query: containment would trap the composer's
  // full-screen (zen) mode inside this pane.
  const [wide, setWide] = createSignal(false);
  onSettled(() => {
    const measure = () => setWide(root.clientWidth >= SPLIT_PX);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  });

  const param = (k: string) => String(searchParams[k] ?? "");
  const noteParam = createMemo(() => param("note"));
  const isNew = () => noteParam() === "new";
  const filtered = () => ["tag", "cat", "dbegin", "search", "starred"].some((k) => !!param(k));

  // ── Loading ───────────────────────────────────────────────────────────────

  // As a string, so opening a note (another query param) doesn't refetch.
  const query = createMemo(() => auth.loading || !auth()?.nick ? "" : JSON.stringify({
    tag:     param("tag")    || undefined,
    cat:     param("cat")    || undefined,
    dbegin:  param("dbegin") || undefined,
    dend:    param("dend")   || undefined,
    search:  param("search") || undefined,
    starred: !!param("starred") || undefined,
  }));
  createEffect(query, (q) => { if (q) void loadNotes(JSON.parse(q)); });

  const listed = createMemo(() => notes().find((n) => n.uuid === noteParam()));
  const missing = () => linked()?.uuid === noteParam() && !linked()!.note;

  const current = createMemo<Note | undefined>(() => {
    const uuid = noteParam();
    if (isNew()) return undefined;
    if (!uuid) return wide() ? notes()[0] : undefined;
    return listed() ?? (linked()?.uuid === uuid ? linked()!.note ?? undefined : undefined);
  });

  createEffect(
    () => (noteParam() && !isNew() && loaded() && !loading() && !listed() && linked()?.uuid !== noteParam() ? noteParam() : ""),
    (uuid) => { if (uuid) void fetchLinked(uuid); },
  );

  // ── Acting on a note ──────────────────────────────────────────────────────

  const [confirming, setConfirming] = createSignal<string | null>(null);

  function edit(note: Note) {
    // Its window is open: one draft, one composer.
    const win = composerEntries().find((e) => e.scope === `note:edit:${note.mid}`);
    if (win) return restoreComposer(win.id);
    setConfirming(null);
    setEditing(note.uuid);
    if (noteParam() !== note.uuid) setSearchParams({ note: note.uuid });
  }

  function askDelete(note: Note) {
    setConfirming(note.uuid);
    if (noteParam() !== note.uuid) setSearchParams({ note: note.uuid });
  }

  function remove(note: Note) {
    setConfirming(null);
    if (noteParam() === note.uuid) setSearchParams({ note: undefined }, { replace: true });
    void removeNote(note);
  }

  // e / d / o act on the focused row, else on the open note.
  const target = (): Note | undefined => {
    const item = document.activeElement?.closest<HTMLElement>(".hz-item, .hz-row, .hz-post");
    if (!item) return current();
    return root.contains(item) ? notes().find((n) => n.uuid === item.dataset.note) : undefined;
  };
  const withTarget = (run: (n: Note) => void) => () => {
    const n = target();
    if (!n || editing() === n.uuid) return false;
    run(n);
  };
  useShortcuts("items", () => ({
    "item.edit": withTarget(edit),
    "item.delete": withTarget((n) => (confirming() === n.uuid ? remove(n) : askDelete(n))),
    "item.menu": () => {
      const more = target() && page?.querySelector<HTMLElement>('[data-key="item.menu"]');
      if (!more) return false;
      more.click();
    },
  }));
  // J / K scroll the open page where it has a scrollbar of its own.
  const scrollPage = (dir: 1 | -1) => () => {
    if (!page || page.scrollHeight <= page.clientHeight) return false;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    page.scrollBy({ top: dir * page.clientHeight * 0.8, behavior: smooth ? "smooth" : "auto" });
  };
  useShortcuts("reader", () => ({ "reader.down": scrollPage(1), "reader.up": scrollPage(-1) }));

  // ── List ↔ page on a narrow pane ──────────────────────────────────────────

  const pageOpen = () => !!noteParam();
  createEffect(noteParam, (now, prev) => {
    page?.scrollTo({ top: 0 });
    // Which layout it is now, not a reason to scroll when it changes.
    if (prev === undefined || untrack(wide)) return;
    requestAnimationFrame(() => {
      // Opening starts at the top; coming back finds the row you left.
      if (now) root.scrollIntoView({ block: "start" });
      else root.querySelector<HTMLElement>(`[data-note="${CSS.escape(prev)}"]`)?.scrollIntoView({ block: "center" });
    });
  });

  // ── Notebooks ─────────────────────────────────────────────────────────────

  const [books] = createQueryResource(
    "composer-categories", // the composer's own key: one request for both
    () => (auth()?.nick ? { channelNick: auth()!.nick, type: "notes" as const } : null),
    fetchCategories,
  );
  const tab = () => (param("cat") ? `cat:${param("cat")}` : param("starred") ? "starred" : "all");
  const tabs = createMemo(() => {
    const names = (books() ?? []).map((c) => c.name);
    const active = param("cat");
    if (active && !names.includes(active)) names.push(active);
    return [
      { value: "all", label: t("notepad.all_notes") },
      { value: "starred", label: t("notepad.starred"), icon: <MdFillStar size={14} /> },
      ...names.map((n) => ({ value: `cat:${n}`, label: n })),
    ];
  });
  const pickTab = (v: string) => setSearchParams({
    cat: v.startsWith("cat:") ? v.slice(4) : undefined,
    starred: v === "starred" ? "1" : undefined,
    note: undefined,
  });

  return (
    <div ref={root} class="hz-notepad max-w-5xl mx-auto space-y-3 scroll-mt-4">
      <Show when={wide() || !pageOpen()}>
        <Tabs label={t("widgets.note_categories")} variant="underline" value={tab()} onChange={pickTab} items={tabs()} />
      </Show>

      <Card
        class={`hz-notes overflow-clip ${wide() ? "flex h-[calc(100dvh-12rem-var(--hz-frame))] min-h-[26rem]" : ""} ${
          // "Translucent surfaces" blurs the card, and a blurred box would
          // keep the full-screen composer inside it.
          zenMode() ? "[backdrop-filter:none]!" : ""
        }`}
      >
        <div class={wide() ? "w-64 lg:w-72 shrink-0 border-r border-rim overflow-y-auto" : pageOpen() ? "hidden" : ""}>
          <NoteList current={current()?.uuid} filtered={filtered()} />
        </div>

        <Show when={wide() || pageOpen()}>
          <div ref={page} class={`flex-1 min-w-0 flex flex-col ${wide() ? "overflow-y-auto" : "min-h-[70dvh]"}`}>
            <Show
              when={!isNew()}
              fallback={<NoteEditor back={!wide()} />}
            >
              <Show
                when={current()?.uuid}
                keyed
                fallback={
                  <Show when={missing() || (loaded() && !pageOpen())}>
                    <Show when={!wide()}><div class="p-4"><BackToList /></div></Show>
                    <EmptyState class="flex-1" icon={<MdOutlineEdit_note />}>
                      {missing() ? t("notepad.note_missing") : filtered() ? t("notepad.select_note") : t("notepad.create_first")}
                    </EmptyState>
                  </Show>
                }
              >
                {(uuid) => {
                  // Deleting drops the note a beat before this block goes.
                  const note = createMemo<Note>((prev) => {
                    const n = current();
                    return n?.uuid === uuid ? n : prev!;
                  });
                  return (
                    <Show
                      when={editing() === uuid}
                      fallback={
                        <NoteReader
                          note={note()}
                          back={!wide()}
                          confirming={confirming() === uuid}
                          onEdit={() => edit(note())}
                          onAskDelete={() => askDelete(note())}
                          onCancelDelete={() => setConfirming(null)}
                          onDelete={() => remove(note())}
                        />
                      }
                    >
                      <NoteEditor note={note()} back={!wide()} />
                    </Show>
                  );
                }}
              </Show>
            </Show>
          </div>
        </Show>
      </Card>
    </div>
  );
}
