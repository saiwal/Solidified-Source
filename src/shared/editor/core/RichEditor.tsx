import { POST_PROSE } from "@/shared/lib/prose";
import { createEffect, createMemo, createSignal, flush, onCleanup, useContext, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import EditorStats, { ZenToggleButton } from "../components/EditorStats";
import { ZenHostContext } from "../components/ComposerShell";
import type { AttachmentActions } from "../attachments/useAttachmentActions";
import { ComposerFrameContext } from "@/shared/views/modal-host";
import { Portal } from "@solidjs/web";
import { topLayer } from "@utsukta/spa-core/lib/top-layer";
import type { EditorCapabilities, EditorTab, MimeType } from "../types/editor.types";
import { canUseWysiwyg } from "@utsukta/spa-core/lib/mimetypes";
import { countWords } from "../lib/textStats";
import EditorToolbar from "./EditorToolbar";
import { sourceToHtml, padTrailingBlock, keepTrailingSpace, hydrateShareEmbeds, hydrateCardEmbeds, hydrateLatexEmbeds } from "./sourceToHtml";
import { completesMarkdownBlock } from "./markdownProtect";
import { htmlToSource } from "./htmlToSource";
import { indentListItem, outdentListItem } from "./listIndent";
import { createEditHistory, type Snapshot } from "./editHistory";
import { roundTripsCleanly, type WysiwygGate } from "./wysiwygSafe";
import { mapSelection, splice } from "@utsukta/spa-core/lib/collab-text";
import type { CoEdit } from "@utsukta/spa-core/lib/coedit";
import { cleanPastedHtml, isInternalPaste } from "./pasteClean";
import { autoFormatRule, autoFormatTyped } from "./autoFormat";
import { isEmpty, quoteAt, setBox } from "./blockOps";
import LinkPopover, { normalizeUrl } from "./LinkPopover";
import TableTools, { addRow } from "./TableTools";
import FindReplace from "./FindReplace";
import { TbOutlineFloatCenter, TbOutlineFloatLeft, TbOutlineFloatNone, TbOutlineFloatRight } from "solid-icons/tb";
import { IconButton } from "@ui/Button";
import { isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { hydrateMapEmbeds, useMapsEnabled } from "@utsukta/spa-core/lib/useOsmMap";
import { useNavData } from "@utsukta/spa-core/store/nav-store";
import { DEFAULT_TMS } from "@utsukta/spa-core/lib/osm";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Button } from "@ui/Button";
import { Input, Textarea } from "@ui/Field";
import { isAction } from "@utsukta/spa-core/lib/shortcuts";

interface Props {
  body: string;
  onInput: (v: string) => void;
  capabilities: EditorCapabilities;
  /** Forwarded to EditorToolbar, which renders upload/browse/camera before
   *  the link button. Omitted, AttachmentBar keeps those buttons instead. */
  attach?: AttachmentActions;
  tab: EditorTab;
  onTabChange: (t: EditorTab) => void;
  mimetype?: MimeType;
  onCtrlEnter?: () => void;
  /** Return true to consume Enter and suppress the default newline insertion. */
  onEnter?: () => boolean;
  /**
   * Receives files pasted from the clipboard (screenshots, copied images) or
   * dropped onto the typing surface. When set, those are consumed here
   * instead of the browser default, which would dump the image into the
   * WYSIWYG as an inline base64 data: URI — a body classic Hubzilla and
   * federated receivers won't render, and which bloats every stored copy.
   */
  onPasteFiles?: (files: File[]) => void;
  /**
   * Alt text changed in the image popup, reported by image URL — lets the
   * composer sync it back onto the matching attachment chip's ALT badge.
   */
  onImageAlt?: (src: string, alt: string) => void;
  /**
   * Overrides the capability gate on the Write tab — pass createWysiwygGate()
   * wherever the body is stored in the format it was typed in: the tab opens
   * freely for a body the round trip preserves, and otherwise asks first
   * (or refuses, when switching would delete content).
   */
  wysiwygGate?: WysiwygGate;
  /**
   * Co-editing (lib/coedit.ts `useCoEdit`): once synced, the body is a shared
   * draft — source view only, others' changes arrive as they type, undo
   * covers only our own edits.
   */
  collab?: CoEdit;
  /** The document is yours alone (a note): the others in it are your own tabs
   *  and devices, so the notice says that, and only while there is one. */
  collabOwn?: boolean;
  placeholder?: string;
  /** Language of the text, for spellcheck and screen readers; defaults to the UI's. */
  lang?: string;
  minHeight?: string;
  /** Caps the editing surface's growth — it scrolls internally past this. */
  maxHeight?: string;
  /** Let the user drag-resize the editing surface vertically. */
  resizable?: boolean;
  /**
   * Stretches the surface to fill its ancestor's height instead of capping
   * at maxHeight — for modals that give RichEditor a real bounded height to
   * grow into. Has no effect if no ancestor in the flex chain is bounded.
   */
  fill?: boolean;
  /** Extra buttons for the toolbar's right end. */
  toolbarTrailing?: JSX.Element;
  /** Rendered beside the typing surface, bottom-aligned — chat's send button,
   *  the way messaging apps put it next to the input rather than below it. */
  surfaceTrailing?: JSX.Element;
  /** Drop the counts + source-toggle row — for chat, which places its own
   *  source toggle and has no use for a word count. */
  hideStats?: boolean;
}

export default function RichEditor(props: Props) {
  const { t, locale } = useI18n();
  // The writing's language, not the interface's, when the composer knows it
  // (an article's language field) — Firefox and Safari pick the spellcheck
  // dictionary from it; screen readers the pronunciation.
  const textLang = () => props.lang || locale();
  let editorRef: HTMLDivElement | undefined;
  let wrapperEl: HTMLDivElement | undefined;
  let textareaRef: HTMLTextAreaElement | undefined;
  // (mimetype, body) signature the DOM currently reflects — set whenever *we*
  // write to the DOM, whether from typing (DOM→body echo) or an external body
  // change. The sync effect only re-renders when props no longer match this,
  // so an external update (e.g. inserting an attachment) is never dropped.
  // A prior isUserTyping boolean tried to infer this from event timing, but a
  // stray "input" event (e.g. fired on blur when focus moved to an unrelated
  // button) could leave it stuck true and silently swallow the next sync.
  let domSig: string | null = null;
  // The next body change came from the shared text (someone else, or our undo):
  // re-render keeping the caret, never insertAtCaret (that's for our own appends).
  let remoteBody = false;

  const mime = (): MimeType => props.mimetype ?? "text/bbcode";
  /** Whether bbcode in a Markdown body still gets expanded (EditorCapabilities.bbcodeFallback). */
  const bbOk = () => props.capabilities.bbcodeFallback ?? true;
  // Which formats may use the WYSIWYG surface. It round-trips the whole body
  // through htmlToSource() on every keystroke, so a format is only safe here
  // if that round trip is lossless: bbcode always, and markdown on the
  // surfaces whose body is converted to bbcode on save (nonBbcodeWysiwyg —
  // posts and comments). text/html and text/plain stay source-only; plain has
  // no branch in htmlToSource at all and would come back as bbcode.
  // Derived rather than pushed back through onTabChange so the caller's tab
  // state is left untouched and the WYSIWYG tab returns as it was.
  // The composer decides this for formats stored as typed (see
  // wysiwygSafe.ts); everything else keeps the plain capability answer.
  const coediting = () => !!props.collab?.active();
  // Co-editing, the surface writes the whole document back on every keystroke,
  // so it's offered only while the shared text survives that trip unchanged —
  // otherwise its normalisation would rewrite the others' text. No "rewrite
  // anyway": that would be everyone's text.
  const sharedTripClean = createMemo(() => coediting() && roundTripsCleanly(props.body, mime(), bbOk()));
  const wysiwygAllowed = () =>
    (!coediting() || sharedTripClean()) &&
    (props.wysiwygGate?.available() ?? canUseWysiwyg(mime(), props.capabilities.nonBbcodeWysiwyg));
  /** The toggle shows for a gated body too — clicking it asks or explains. */
  const toggleOffered = () => {
    const m = props.wysiwygGate?.mode();
    return wysiwygAllowed() || (!coediting() && (m === "confirm" || m === "blocked"));
  };
  const toggleTab = () => {
    flushEcho();
    if (tab() === "source" && !wysiwygAllowed()) {
      const gate = props.wysiwygGate!;
      if (gate.mode() === "blocked") { alert(t("editor.wysiwyg_blocked")); return; }
      if (!confirm(t("editor.wysiwyg_rewrite_confirm"))) return;
      gate.force();
      props.onTabChange("wysiwyg");
      return;
    }
    props.onTabChange(tab() === "wysiwyg" ? "source" : "wysiwyg");
  };
  const tab = (): EditorTab => (wysiwygAllowed() ? props.tab : "source");
  const sig = () => `${mime()} ${props.body}`;
  const minH = () =>
    props.minHeight ??
    (props.capabilities.toolbar === "comment" ? "130px" : "150px");
  // In fill mode the bounded ancestor (ComposerShell's floor) sets the height,
  // so the caller's 150px floor only stops the surface shrinking — in a docked
  // panel that pushed the stats row and the toolbar out of view. 60px instead
  // of 0: an ancestor that is momentarily unbounded (a dock panel mid-layout)
  // would otherwise collapse the surface to nothing, and 60 + stats + a
  // two-row toolbar still fits the 180px docked floor.
  const surfaceMinH = () => (props.fill ? "60px" : minH());
  // A ceiling so the surface scrolls internally instead of growing forever —
  // in px/vh (never %) so it self-caps even when nothing above it in the DOM
  // gives it a bounded height to grow against (e.g. plain page-flow composers).
  // In fill mode there's no ceiling here at all — the surface instead grows
  // via flex-1 to whatever bounded height its ancestor provides.
  // Clamped so the ceiling can never sit below the floor. Without the clamp a
  // caller asking for a tall surface (the page-hosted composers) got
  // max-height 50vh < its own min-height on any normal laptop, so the surface
  // could not grow to the height its wrapper had already reserved — and the
  // shortfall showed as dead space under the toolbar.
  const maxH = () => {
    if (props.fill) return undefined;
    const ceiling =
      props.maxHeight ?? (props.capabilities.toolbar === "comment" ? "260px" : "50vh");
    return `max(${ceiling}, ${minH()})`;
  };
  const surfaceGrowClass = () => (props.fill ? "flex-1 min-h-0" : "grow");
  // No toolbar docked below means nothing to square the bottom corners against,
  // and no chrome to sit apart from — the surface blends into its host card.
  const surfaceSkin = () =>
    props.capabilities.toolbar === "none" ? "rounded-lg" : "rounded-t-lg bg-elevated";
  const inShell = useContext(ZenHostContext);
  // Zen is a full-viewport writing mode driven by a single global signal
  // (zen.ts), so it cannot serve two docked composers at once — and it means
  // nothing in a 416px panel anyway. Expand to page mode instead.
  const frame = useContext(ComposerFrameContext);
  const zenOffered = () => inShell && frame?.mode() !== "dock";

  // Seed the WYSIWYG surface whenever it (re)mounts. The <Show> around the
  // surface destroys the div on every tab switch, so this must run per mount
  // (a plain onMount fires once per component and would leave the div blank
  // after source → wysiwyg round-trips).
  // Fill the display side of non-editable embeds after (re)writing the
  // surface: reshares, cards and [map] previews. Their source lives in data-*
  // attributes, so none of this touches the body.
  const mapsOn = useMapsEnabled();
  const navData = useNavData();
  const hydrateEmbeds = (el: HTMLElement) => {
    hydrateShareEmbeds(el);
    hydrateCardEmbeds(el);
    const osm = mapsOn() ? navData()?.osm : null;
    if (osm) hydrateMapEmbeds(el, { tms: osm.tmsserver || DEFAULT_TMS, zoom: osm.zoom ?? 16, marker: osm.marker ?? 1 });
  };

  // A ref: fills the surface once per mount from the current body. Later body
  // changes reach the DOM through the sync effect, so these reads are a seed.
  const seedEditor = (el: HTMLDivElement) => untrack(() => {
    editorRef = el;
    checksObserver.disconnect();
    checksObserver.observe(el, { childList: true, subtree: true });
    cancelEcho();
    el.innerHTML = padTrailingBlock(keepTrailingSpace(props.body, sourceToHtml(props.body, mime())));
    domSig = sig();
    hydrateEmbeds(el);
    if (props.capabilities.latexMode === "live") hydrateLatexEmbeds(el);
    setImgSel(null);
  });

  // The caret as a text offset into the surface. A Range wouldn't do: the
  // blur pass (opening a picker blurs the editor) replaces every node, so a
  // saved Range is detached by the time the insert lands.
  let caretOffset: number | null = null;
  // The same for the source tab: its text and cursor as last seen, so an
  // appended insert can be told apart from typing and moved to the cursor.
  let sourceSeen: { body: string; at: number } | null = null;
  const trackCaret = () => {
    if (textareaRef && document.activeElement === textareaRef) {
      sourceSeen = { body: textareaRef.value, at: textareaRef.selectionEnd };
      return;
    }
    const sel = window.getSelection();
    if (!editorRef || !sel?.rangeCount) return;
    // Only while the surface has focus: the blur pass's innerHTML swap
    // collapses the selection to (editorRef, 0), and the selectionchange it
    // queues fires after focus has left — recording that would put every
    // attachment insert at the start of the body.
    if (!editorRef.contains(document.activeElement)) return;
    const r = sel.getRangeAt(0);
    if (!editorRef.contains(r.endContainer)) return;
    const pre = document.createRange();
    pre.selectNodeContents(editorRef);
    pre.setEnd(r.endContainer, r.endOffset);
    caretOffset = pre.toString().length;
    if (!heldRange) lastRange = r.cloneRange();
  };
  // Closing a dialog refocuses the surface with the caret at the start, so an
  // insert from one (photo picker, card, map…) landed there. Hold the selection
  // from the blur and put it back on that focus.
  let lastRange: Range | null = null;
  let heldRange: Range | null = null;
  const onEditorFocus = () => {
    const held = heldRange;
    heldRange = null;
    if (!held || !editorRef?.contains(held.startContainer)) return;
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(held);
  };
  document.addEventListener("selectionchange", trackCaret);
  onCleanup(() => document.removeEventListener("selectionchange", trackCaret));

  createEffect(() => ({ source: tab() === "source", body: props.body }), ({ source, body }) => {
    const seen = sourceSeen;
    if (!source || !seen || seen.body === body) return;
    sourceSeen = null;
    // "\n" + suffix is appendInsert's shape; typing went through onTextareaInput.
    if (restoring || remoteBody || !seen.body || seen.at >= seen.body.length || !body.startsWith(seen.body)) return;
    const suffix = body.slice(seen.body.length);
    const before = seen.body.slice(0, seen.at), after = seen.body.slice(seen.at);
    const block = suffix.startsWith("\n");
    const text = (block && before.endsWith("\n") ? suffix.slice(1) : suffix) + (block && !after.startsWith("\n") ? "\n" : "");
    const at = seen.at + text.length;
    props.onInput(before + text + after);
    requestAnimationFrame(() => {
      if (tab() !== "source") return;
      textareaRef?.setSelectionRange(at, at);
      sourceSeen = { body: before + text + after, at };
    });
  });

  const rangeAtOffset = (root: HTMLElement, offset: number): Range => {
    const r = document.createRange();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const len = n.textContent?.length ?? 0;
      if (offset <= len) {
        r.setStart(n, offset);
        r.collapse(true);
        return r;
      }
      offset -= len;
    }
    r.selectNodeContents(root);
    r.collapse(false);
    return r;
  };

  // Callers insert attachments by appending to the body (appendInsert) —
  // they can't know where the caret is. When the new body is the DOM's body
  // plus a suffix, put that suffix at the caret instead, and echo the
  // resulting body back. Returns false to fall through to a full re-render.
  const insertAtCaret = (): boolean => {
    if (!editorRef || caretOffset === null || !domSig?.startsWith(`${mime()} `)) return false;
    const prev = domSig.slice(mime().length + 1);
    if (!prev || !props.body.startsWith(prev) || props.body === prev) return false;
    const raw = props.body.slice(prev.length);
    const suffix = raw.replace(/^\n/, "");
    let html = sourceToHtml(suffix, mime()).trim();
    // appendInsert (attachments) always leaves a newline at the boundary and
    // stays a block. Without one it is an inline append (chat's emoji picker),
    // but marked wraps even ":smile: " in a <p>, which landed on a line of its
    // own. marked also trims the trailing space, so put that back.
    const inline = !raw.startsWith("\n") && !prev.endsWith("\n");
    if (inline && html.startsWith("<p>") && html.endsWith("</p>") && !html.includes("<p", 1)) {
      html = html.slice(3, -4) + (/\s$/.test(suffix) ? " " : "");
    }
    // The live caret where there is one: media has no text, so by offset a
    // second insert would land before the first.
    const live = window.getSelection();
    const focused = editorRef.contains(document.activeElement) && live?.rangeCount && editorRef.contains(live.anchorNode);
    const range = focused ? live.getRangeAt(0).cloneRange() : rangeAtOffset(editorRef, caretOffset);
    range.collapse(false);
    const frag = range.createContextualFragment(html);
    // Chrome has no caret position after a bare player, and silently moves to
    // the start of the text; a zero-width space (stripped on save) gives it one.
    if (/<\/(?:video|audio)>(?:<\/p>)?$/.test(html)) frag.append("\u200B");
    const last = frag.lastChild;
    range.insertNode(frag);
    // Caret after the insert, so the next one (or typing) follows it — same
    // focus condition as the re-render effect below.
    const active = document.activeElement;
    if (last && (editorRef.contains(active) || active === document.body || active === null)) {
      range.setStartAfter(last);
      range.collapse(true);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    cancelEcho();
    const next = htmlToSource(editorRef.innerHTML, mime(), bbOk());
    domSig = `${mime()} ${next}`;
    hydrateEmbeds(editorRef);
    if (props.capabilities.latexMode === "live") hydrateLatexEmbeds(editorRef);
    props.onInput(next);
    return true;
  };

  // A remote change while co-editing: the whole surface again, with our
  // selection carried through the change in its rendered text.
  const rerenderKeepingCaret = (el: HTMLDivElement, body: string, m: MimeType) => {
    const focused = el.contains(document.activeElement);
    const sel = window.getSelection();
    const offsets = (): [number, number] | null => {
      if (!focused || !sel?.rangeCount || !el.contains(sel.getRangeAt(0).startContainer)) return null;
      const r = sel.getRangeAt(0);
      const at = (n: Node, o: number) => { const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(n, o); return pre.toString().length; };
      return [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
    };
    const before = el.textContent ?? "";
    const was = offsets();
    cancelEcho();
    el.innerHTML = padTrailingBlock(keepTrailingSpace(body, sourceToHtml(body, m)));
    hydrateEmbeds(el);
    if (props.capabilities.latexMode === "live") hydrateLatexEmbeds(el);
    setImgSel(null);
    setLinkEl(null);
    setTableCell(null);
    if (!was || !sel) return;
    const d = splice(before, el.textContent ?? "");
    const [s, e] = d ? mapSelection([{ retain: d.at }, { delete: d.del }, { insert: d.ins }], was[0], was[1]) : was;
    const r = rangeAtOffset(el, s);
    if (e !== s) r.setEnd(rangeAtOffset(el, e).startContainer, rangeAtOffset(el, e).startOffset);
    sel.removeAllRanges();
    sel.addRange(r);
  };

  // Re-render whenever body/mimetype changed for a reason other than us
  // echoing the DOM back (attachment insert, draft load, tab switch, reset, …).
  createEffect(() => ({ nextSig: sig(), wysiwyg: tab() === "wysiwyg", body: props.body, mime: mime() }), ({ nextSig, wysiwyg, body, mime: m }) => {
    // An undo step is a whole new body, never an append: insertAtCaret would
    // splice a redo's suffix in at the caret instead of where it belongs.
    const remote = remoteBody;
    remoteBody = false;
    if (wysiwyg && editorRef && nextSig !== domSig && remote) {
      // One-off DOM rebuild: its embed hydration reads settings it needn't track.
      const el = editorRef;
      untrack(() => rerenderKeepingCaret(el, body, m));
      domSig = nextSig;
      return;
    }
    if (wysiwyg && editorRef && nextSig !== domSig && (restoring || !insertAtCaret())) {
      cancelEcho();
      editorRef.innerHTML = padTrailingBlock(keepTrailingSpace(body, sourceToHtml(body, m)));
      domSig = nextSig;
      hydrateEmbeds(editorRef);
      if (props.capabilities.latexMode === "live") hydrateLatexEmbeds(editorRef);
      setImgSel(null); // DOM was replaced — a selected <img> no longer exists
      setLinkEl(null);
      setTableCell(null);
      // Placing a selection inside a contenteditable focuses it, so only move
      // the caret when focus isn't in another field (e.g. the alt-text box,
      // whose per-keystroke body patches land here).
      const active = document.activeElement;
      // restoreSnapshot places the caret itself, at the step's own position.
      if (!restoring && (editorRef.contains(active) || active === document.body || active === null)) {
        const range = document.createRange();
        const sel = window.getSelection();
        range.selectNodeContents(editorRef);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);
        // Follow the caret: an inserted image sits below the fold, and its
        // height is only known once it loads, so scroll again on load.
        const el = editorRef;
        const follow = () => {
          el.scrollTop = el.scrollHeight;
          // block:"nearest" also nudges any outer scroller (page-flow
          // composers, where the surface itself never scrolls).
          el.lastElementChild?.scrollIntoView({ block: "nearest" });
        };
        follow();
        el.querySelectorAll("img").forEach((img) => {
          if (!img.complete) img.addEventListener("load", follow, { once: true });
        });
      }
    }
  });

  // Re-render the block the user just finished with Enter, so Markdown takes
  // effect as you write rather than only when focus leaves.
  //
  // Only the *previous* block is touched — never the one holding the caret —
  // so there is no caret to save and restore. That is the whole reason this
  // works on every keystroke's worth of state without fighting the cursor,
  // unlike the blur pass, which replaces the entire surface.
  //
  // Markdown only. Bbcode already has its own settled behaviour here, and
  // re-rendering its tags mid-compose would be a change to a stable feature.
  const renderCompletedBlock = () => {
    if (!editorRef || mime() !== "text/markdown" || !wysiwygAllowed()) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    // Walk up to the direct child of the surface that holds the caret.
    let node: Node | null = sel.getRangeAt(0).startContainer;
    while (node && node.parentNode !== editorRef) node = node.parentNode;
    const caretBlock = node as Element | null;
    if (!caretBlock || caretBlock.parentNode !== editorRef) return;

    const done = caretBlock.previousElementSibling;
    if (!done) return;

    // Already rendered: an embed carries bbcode that must round-trip
    // byte-for-byte, and re-rendering a block that holds one risks nothing but
    // gains nothing either.
    if (done.querySelector("[data-bb-raw],[data-share-id],[data-card-id],[data-latex-raw]")) return;

    const line = htmlToSource(done.outerHTML, mime(), bbOk()).trim();

    // Everything above it, so completesMarkdownBlock() can see an unclosed
    // ``` fence — inside one, nothing is markup.
    const before = Array.from(editorRef.children)
      .slice(0, Array.prototype.indexOf.call(editorRef.children, done))
      .map((el) => el.outerHTML)
      .join("");

    if (!completesMarkdownBlock(line, htmlToSource(before, mime(), bbOk()))) return;

    const rendered = sourceToHtml(line, mime());
    if (!rendered.trim()) return;

    const holder = document.createElement("div");
    holder.innerHTML = rendered;
    if (!holder.firstChild) return;
    done.replaceWith(...Array.from(holder.childNodes));

    // The line may have carried bbcode, which sourceToHtml just turned into
    // fresh embeds needing their previews filled in.
    hydrateEmbeds(editorRef);
    if (props.capabilities.latexMode === "live") hydrateLatexEmbeds(editorRef);
  };

  // Convert WYSIWYG HTML back to the chosen source format before storing.
  // That walks the whole document, so typing schedules it instead of running
  // it per keystroke. Everything that reads the body right away flushes first
  // (blur, Enter/Escape, tab switch, unmount); everything that rewrites the
  // DOM from the body cancels it, since the pending typing is then either
  // re-serialized with the rewrite (insertAtCaret, blur) or deliberately
  // replaced (draft load, reset).
  let pendingEcho: ReturnType<typeof setTimeout> | undefined;
  const cancelEcho = () => { clearTimeout(pendingEcho); pendingEcho = undefined; };
  const echoDom = () => {
    cancelEcho();
    if (!editorRef) return;
    const next = htmlToSource(editorRef.innerHTML, mime(), bbOk());
    domSig = `${mime()} ${next}`;
    props.collab?.local(next);
    props.onInput(next);
  };
  const flushEcho = () => { if (pendingEcho !== undefined) echoDom(); };
  onCleanup(flushEcho);

  const onEditorInput = (e?: InputEvent) => {
    if (!editorRef) return;
    // Backstop for image inserts that never fire paste/drop (mobile keyboards'
    // clipboard images, a browser's own image paste): a data: <img> would be
    // saved as a megabytes-long [img]data:…[/img]. Upload it instead.
    const inlined = editorRef.querySelectorAll<HTMLImageElement>('img[src^="data:"]');
    if (inlined.length) {
      const files = Array.from(inlined, (img, i) => {
        img.remove();
        const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(img.src);
        if (!m?.[2]) return null;
        try {
          const type = m[1] || "image/png";
          const bytes = Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0));
          return new File([bytes], `pasted-${Date.now()}-${i}.${type.split("/")[1]}`, { type });
        } catch { return null; }
      }).filter((f): f is File => f !== null);
      if (files.length) props.onPasteFiles?.(files);
    }
    // Enter (not Shift+Enter, which is insertLineBreak) finished a block.
    if (e?.inputType === "insertParagraph") {
      boxNewItem();
      // Chrome starts a plain line after <h1>–<h5> but repeats an <h6>.
      if (document.queryCommandValue("formatBlock") === "h6" && isEmptyLine()) document.execCommand("formatBlock", false, "div");
      renderCompletedBlock();
    }
    typed = isTyping(e);
    clearTimeout(pendingEcho);
    // Co-editing: into the shared text now, before someone else's change can
    // re-render the surface over typing that hasn't been sent.
    if (untrack(coediting)) echoDom();
    else pendingEcho = setTimeout(echoDom, 120);
    // Last, so the conversion's own input events (re-entering here) win the
    // typed flag: the literal text is one undo step, the conversion the next.
    if (e?.inputType === "insertText" && isFeatureEnabled("spa_autoformat")) {
      autoFormatTyped(editorRef, e.data, flushEcho);
    }
  };

  const onTextareaInput = (e: InputEvent) => {
    typed = isTyping(e);
    const el = e.target as HTMLTextAreaElement;
    const v = el.value;
    sourceSeen = { body: v, at: el.selectionEnd };
    // Into the shared text at once, before a remote change can land in between.
    props.collab?.local(v);
    props.onInput(v);
  };

  // ── Co-editing ─────────────────────────────────────────────────────────────
  // The shared text drives the body while synced (attach), and every other
  // body change — toolbar, inserted attachments — goes into it. Not the first
  // run after joining: the body then is our stale copy, and the room's draft wins.
  createEffect(
    () => ({ c: props.collab, on: coediting(), set: props.onInput }),
    ({ c, on, set }) => (c && on ? c.attach(() => textareaRef, (v) => { remoteBody = true; set(v); }) : undefined),
  );
  let coeditSettled = false;
  createEffect(
    () => ({ c: props.collab, on: coediting(), body: props.body }),
    ({ c, on, body }) => {
      const settled = coeditSettled;
      coeditSettled = on;
      if (c && on && settled) c.local(body);
    },
  );

  // ── Undo / redo (core/editHistory.ts) ─────────────────────────────────────
  // Records every body change, whoever made it, so toolbar actions, inserts
  // and draft loads are undoable too; plain typing coalesces into steps.
  const history = createEditHistory();
  const [histVer, setHistVer] = createSignal(0);
  let typed = false;
  let restoring = false;
  const isTyping = (e?: InputEvent) =>
    !!e && /^(insert(Text|CompositionText|Paragraph|LineBreak)|delete(Content|Word|SoftLine|HardLine))/.test(e.inputType);

  /** Text offsets of the selection within the surface. */
  const surfaceSel = (): [number, number] | null => {
    const sel = window.getSelection();
    if (!editorRef || !sel?.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!editorRef.contains(r.startContainer)) return caretOffset === null ? null : [caretOffset, caretOffset];
    const at = (node: Node, off: number) => {
      const pre = document.createRange();
      pre.selectNodeContents(editorRef!);
      pre.setEnd(node, off);
      return pre.toString().length;
    };
    return [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
  };
  // `mode` passed in where an effect has it: tab() reads co-editing signals,
  // which an effect's apply must not read untracked.
  const snap = (body: string, mode: EditorTab = tab()): Snapshot =>
    mode === "source"
      ? { body, mode: "source", sel: textareaRef ? [textareaRef.selectionStart, textareaRef.selectionEnd] : null }
      : { body, mode: "wysiwyg", sel: surfaceSel() };

  let last: Snapshot = untrack(() => ({ body: props.body, mode: tab(), sel: null }));
  createEffect(() => ({ body: props.body, mode: tab() }), ({ body, mode }) => {
    if (restoring || body === last.body) return;
    history.change(last, typed);
    typed = false;
    last = snap(body, mode);
    setHistVer((v) => v + 1);
  }, { defer: true });

  const restoreSnapshot = (s: Snapshot) => {
    restoring = true;
    try {
      props.onInput(s.body);
    } finally {
      restoring = false;
    }
    last = s;
    setHistVer((v) => v + 1);
    const sel = s.mode === tab() ? s.sel : null;
    if (tab() === "source" && textareaRef) {
      // value={props.body} has updated by now; selection after it.
      const ta = textareaRef;
      ta.focus();
      ta.setSelectionRange(sel?.[0] ?? ta.value.length, sel?.[1] ?? ta.value.length);
      return;
    }
    if (!editorRef) return;
    editorRef.focus();
    const end = editorRef.textContent?.length ?? 0;
    const r = rangeAtOffset(editorRef, sel?.[0] ?? end);
    if (sel && sel[1] !== sel[0]) {
      const e = rangeAtOffset(editorRef, sel[1]);
      r.setEnd(e.startContainer, e.startOffset);
    }
    const ws = window.getSelection();
    ws?.removeAllRanges();
    ws?.addRange(r);
    (r.startContainer.nodeType === Node.TEXT_NODE ? r.startContainer.parentElement : (r.startContainer as Element))
      ?.scrollIntoView({ block: "nearest" });
  };

  const undo = () => {
    if (props.collab?.active()) return props.collab.undo();
    flushEcho();
    flush(); // recorded before it is undone — writes are batched, so the last edit wasn't yet
    const s = history.undo(snap(props.body));
    if (s) restoreSnapshot(s);
  };
  const redo = () => {
    if (props.collab?.active()) return props.collab.redo();
    flushEcho();
    flush(); // recorded before it is undone — writes are batched, so the last edit wasn't yet
    const s = history.redo(snap(props.body));
    if (s) restoreSnapshot(s);
  };
  const historyApi = {
    undo,
    redo,
    canUndo: () => (coediting() ? props.collab!.canUndo() : (histVer(), history.canUndo())),
    canRedo: () => (coediting() ? props.collab!.canRedo() : (histVer(), history.canRedo())),
  };
  // The keyboard's Ctrl+Z is caught in handleKeyDown; this is the rest —
  // the context menu's Undo, mobile keyboards' undo, Edit → Undo.
  const onBeforeInput = (e: InputEvent) => {
    if (e.inputType === "historyUndo") { e.preventDefault(); undo(); }
    else if (e.inputType === "historyRedo") { e.preventDefault(); redo(); }
    // Gboard & co. insert a clipboard image as insertFromPaste with no paste
    // event — the browser default inlines it as base64. Same route as paste.
    else if (e.dataTransfer && filesOf(e.dataTransfer).length) {
      e.preventDefault();
      props.onPasteFiles?.(filesOf(e.dataTransfer));
    }
  };

  let toolbarShortcut: ((e: KeyboardEvent) => boolean) | undefined;

  // ── Find & replace (FindReplace.tsx) ──────────────────────────────────────
  // Full editors, visual tab only — in source the browser's own Ctrl+F stands.
  const [finding, setFinding] = createSignal<{ initial: string; focusReplace: boolean } | null>(null);
  const canFind = () => props.capabilities.toolbar === "full" && tab() === "wysiwyg";
  const openFind = (focusReplace = false) => {
    if (!canFind()) return;
    const sel = window.getSelection()?.toString() ?? "";
    // A selection seeds the field, but only a one-line one — a paragraph
    // selected for something else isn't a search term.
    setFinding({ initial: sel.includes("\n") ? (finding()?.initial ?? "") : sel, focusReplace });
  };
  const closeFind = (at: Range | null) => {
    setFinding(null);
    if (!editorRef) return;
    editorRef.focus();
    if (at && editorRef.contains(at.startContainer)) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(at);
    }
  };

  // Renders bbcode typed (or pasted without triggering the paste-time
  // expansion above) directly into the editor — [share], [img], [url],
  // formatting tags, auto-linked URLs, $…$/$$…$$ math, etc. — once focus
  // leaves the editor. Not done on every keystroke — replacing DOM nodes
  // while the caret is mid-edit would fight cursor position (same reason the
  // body-sync effect above only re-renders on external changes). Toolbar
  // buttons are unaffected: they preventDefault on mousedown, so clicking
  // one never blurs the editor. Scoped to bbcode mode — markdown/html source
  // (wiki, webpage editors) already renders correctly without this pass, and
  // round-tripping through marked/Turndown here would risk lossy rewrites.
  const onEditorBlur = (e: FocusEvent) => {
    if (!editorRef) return;
    flushEcho();
    // Focus moving into the image popup must NOT re-render the surface: that
    // replaces every node, so the <img> imgSel() holds is detached and each
    // width/alt edit lands on an orphan — the popup looked dead. Its buttons
    // additionally preventDefault on mousedown (like the toolbar's) since not
    // every browser focuses a button on click, which would leave no
    // relatedTarget to test here.
    if (popupRef?.contains(e.relatedTarget as Node)) return;
    // Same for the link popover's and table bar's own fields and buttons.
    if ((e.relatedTarget as Element | null)?.closest?.("[data-editor-popup]")) return;
    // Same for focus moving into the toolbar (the emoji picker's autofocused
    // search box is the only child that takes focus): re-rendering here
    // replaces every node, so the range the toolbar saved to insert at is
    // detached and the insert lands at the start of the surface instead.
    if (wrapperEl?.contains(e.relatedTarget as Node)) return;
    // Same for the toolbar's insert dialogs (card, map, LaTeX, diagram,
    // drawing): @ui/Modal portals to <body>, outside wrapperEl, so the check
    // above missed them and every insert landed at the start. A dialog that
    // holds the editor itself (ComposerModal) is ordinary focus movement.
    // Looked up, not read off relatedTarget: showModal() blurs with none.
    if (Array.from(document.querySelectorAll("dialog:modal")).some((d) => !d.contains(editorRef!))) {
      heldRange = lastRange;
      return;
    }
    // The window lost focus (alt-tab), not the editor: it stays the
    // activeElement, and re-rendering would drop the caret to the start.
    if (document.activeElement === editorRef) return;
    setLinkEl(null);
    setTableCell(null);
    if (wysiwygAllowed()) {
      const next = htmlToSource(editorRef.innerHTML, mime(), bbOk());
      editorRef.innerHTML = padTrailingBlock(sourceToHtml(next, mime()));
      domSig = `${mime()} ${next}`;
      hydrateEmbeds(editorRef);
    }
    if (props.capabilities.latexMode === "live") hydrateLatexEmbeds(editorRef);
  };

  // ── Link popover + table bar (LinkPopover.tsx, TableTools.tsx) ───────────
  // Follow the caret: inside a link → its popover, inside a table cell → the
  // table bar. Only while the surface has focus: when it moves into one of
  // those popups' own fields, the popup must stay.
  const [linkEl, setLinkEl] = createSignal<HTMLAnchorElement | null>(null);
  const [tableCell, setTableCell] = createSignal<HTMLTableCellElement | null>(null);
  const trackContext = () => {
    if (!editorRef || tab() !== "wysiwyg" || !editorRef.contains(document.activeElement)) return;
    const sel = window.getSelection();
    const node = sel?.rangeCount ? sel.getRangeAt(0).startContainer : null;
    const el = node && editorRef.contains(node)
      ? (node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element))
      : null;
    const a = el?.closest("a");
    // Photo links ([zrl] around an image) belong to the image popup; embeds
    // aren't editable text.
    setLinkEl(a && editorRef.contains(a) && !a.querySelector("img") && !a.closest(".bb-share-embed, .bb-card-embed-wrap, [contenteditable=false]") ? a : null);
    const cell = el?.closest("td, th") as HTMLTableCellElement | null;
    setTableCell(cell && editorRef.contains(cell) && !cell.closest("[contenteditable=false]") ? cell : null);
  };
  document.addEventListener("selectionchange", trackContext);
  onCleanup(() => document.removeEventListener("selectionchange", trackContext));

  /** Caret to the end of `el`'s contents, the surface focused. */
  const caretInto = (el: Element) => {
    editorRef?.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
  };

  const onTableChange = (focus: Element | null) => {
    if (focus?.isConnected) caretInto(focus);
    else editorRef?.focus();
    trackContext();
    onEditorInput();
  };

  // Tab / Shift+Tab in a table cell moves to the next / previous cell; Tab in
  // the last one adds a row, as word processors do.
  const handleCellTab = (e: KeyboardEvent, el: Element): boolean => {
    const cell = el.closest("td, th");
    const table = cell?.closest("table");
    if (!cell || !table || !editorRef!.contains(table)) return false;
    e.preventDefault();
    const cells = Array.from(table.querySelectorAll("td, th")).filter((c) => c.closest("table") === table);
    const i = cells.indexOf(cell);
    let next = cells[i + (e.shiftKey ? -1 : 1)];
    if (!next && !e.shiftKey) {
      const rows = (table as HTMLTableElement).rows;
      next = addRow(rows[rows.length - 1], false).cells[0];
      onEditorInput();
    }
    if (next) caretInto(next);
    return true;
  };

  // Tab / Shift+Tab inside a list nests / un-nests the item, word-processor
  // style. Outside a list Tab keeps moving focus, so keyboard users can leave.
  const handleListTab = (e: KeyboardEvent): boolean => {
    if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey || !editorRef) return false;
    if (document.querySelector("[data-suggest-popup]")) return false;
    const sel = window.getSelection();
    if (!sel?.rangeCount) return false;
    const range = sel.getRangeAt(0);
    const start = range.startContainer;
    const el = start.nodeType === Node.TEXT_NODE ? start.parentElement : (start as Element);
    const li = el?.closest("li");
    // A list inside a cell nests as usual; otherwise a cell's Tab moves on.
    if (el && (!li || !editorRef.contains(li)) && handleCellTab(e, el)) return true;
    if (!li || !editorRef.contains(li) || li.closest(".checklist")) return false;
    e.preventDefault();
    // Moving the <li> collapses the selection to its old parent; put it back.
    const { startContainer, startOffset, endContainer, endOffset } = range;
    if (!(e.shiftKey ? outdentListItem(li) : indentListItem(li))) return true;
    const r = document.createRange();
    r.setStart(startContainer, startOffset);
    r.setEnd(endContainer, endOffset);
    sel.removeAllRanges();
    sel.addRange(r);
    onEditorInput();
    return true;
  };

  // ── Checklists, code spellcheck ───────────────────────────────────────────
  // Rendered boxes are `disabled` (bbcode.ts bbChecklist) — right for a post,
  // but a disabled input swallows clicks, so inside the editor they're armed.
  // Only the `checked` *attribute* reaches the body (htmlToSource, turndown),
  // so a toggle writes it back. Code is exempt from spellcheck — `npm run
  // build` isn't a typo. Neither attribute reaches a bbcode/markdown body;
  // HTML bodies are stored as the DOM itself and would keep both, so they're
  // left alone.
  const checkItem = (li: Element | null | undefined) =>
    li?.querySelector(":scope > input[type=checkbox]") ? li : null;
  const armChecks = (root: Element) => {
    if (mime() === "text/html") return;
    root.querySelectorAll("li > input[type=checkbox][disabled]").forEach((b) => b.removeAttribute("disabled"));
    const code = [...(root.matches("pre, code") ? [root] : []), ...Array.from(root.querySelectorAll("pre, code"))];
    code.forEach((c) => c.setAttribute("spellcheck", "false"));
  };
  const checksObserver = new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach((n) => n.nodeType === 1 && armChecks(n as Element));
  });
  onCleanup(() => checksObserver.disconnect());
  const onEditorChange = (e: Event) => {
    const box = e.target as HTMLInputElement;
    if (box.type !== "checkbox" || !checkItem(box.parentElement)) return;
    box.toggleAttribute("checked", box.checked);
    onEditorInput();
  };
  /** Enter in a checklist: an empty item leaves the list; otherwise native. */
  const checklistEnter = (e: KeyboardEvent): boolean => {
    const sel = window.getSelection();
    const n = sel?.rangeCount ? sel.getRangeAt(0).startContainer : null;
    const li = checkItem((n?.nodeType === Node.TEXT_NODE ? n.parentElement : (n as Element | null))?.closest("li"));
    if (!li || !editorRef?.contains(li) || (li.textContent ?? "").replace(/[\s\u200B]/g, "")) return false;
    e.preventDefault();
    const list = li.parentElement!;
    const line = document.createElement("div");
    line.appendChild(document.createElement("br"));
    list.after(line);
    li.remove();
    if (!list.querySelector("li")) list.remove();
    caretInto(line);
    onEditorInput();
    return true;
  };
  const caretEl = (): Element | null => {
    const sel = window.getSelection();
    const n = sel?.rangeCount && sel.isCollapsed ? sel.getRangeAt(0).startContainer : null;
    const el = n?.nodeType === Node.TEXT_NODE ? n.parentElement : (n as Element | null);
    return el && editorRef?.contains(el) ? el : null;
  };
  const isEmptyLine = () => { const h = caretEl()?.closest("h6"); return !!h && isEmpty(h); };
  /**
   * Enter in a quote or spoiler: stay in it (Chrome splits a quote whose text
   * sits directly inside, making two), and leave it from an empty last line.
   */
  const quoteEnter = (): boolean => {
    const el = caretEl();
    const box = el?.closest("blockquote, details > div");
    if (!el || !box || !editorRef!.contains(box) || el.closest("li, pre, td, th, summary, h1, h2, h3, h4, h5, h6, [contenteditable=false]")) return false;
    const line = el.closest("p, div");
    const own = line && line !== box && box.contains(line) ? line : null;
    if (own) {
      if (!isEmpty(own) || own.nextElementSibling) return false;
    } else {
      const r = window.getSelection()!.getRangeAt(0);
      const [head, tail] = [document.createRange(), document.createRange()];
      head.selectNodeContents(box);
      head.setEnd(r.startContainer, r.startOffset);
      tail.selectNodeContents(box);
      tail.setStart(r.startContainer, r.startOffset);
      const before = head.cloneContents(), after = tail.cloneContents();
      const lastBefore = Array.from(before.childNodes).filter((n) => n.textContent || n.nodeName !== "#text").pop();
      const atEmptyEnd = (!lastBefore || lastBefore.nodeName === "BR") && isEmpty(after) && after.querySelectorAll("br").length <= 1;
      if (!atEmptyEnd) { document.execCommand("insertLineBreak"); return true; }
      // The line itself: its filler <br>, and the break that started it.
      for (const want of ["filler", "break"]) {
        const l = Array.from(box.childNodes).filter((n) => n.textContent || n.nodeName !== "#text").pop();
        if (l?.nodeName === "BR" && (want === "break" || tail.intersectsNode(l))) l.remove();
      }
    }
    own?.remove();
    if (isEmpty(box) && quoteAt(box, editorRef!)) {
      const div = document.createElement("div");
      div.appendChild(document.createElement("br"));
      box.replaceWith(div);
      caretInto(div);
      onEditorInput();
      return true;
    }
    const outer = box.parentElement!.nodeName === "DETAILS" ? box.parentElement! : box;
    const div = document.createElement("div");
    div.appendChild(document.createElement("br"));
    // The spare line kept after a last block (padTrailingBlock) is this one.
    const next = outer.nextElementSibling;
    if (next?.nodeName === "P" && !next.nextSibling && isEmpty(next)) next.remove();
    outer.after(div);
    caretInto(div);
    onEditorInput();
    return true;
  };
  /** After a native Enter split a checklist item, give the new one its box. */
  const boxNewItem = () => {
    const sel = window.getSelection();
    const n = sel?.rangeCount ? sel.getRangeAt(0).startContainer : null;
    const li = (n?.nodeType === Node.TEXT_NODE ? n.parentElement : (n as Element | null))?.closest("li");
    if (!li || checkItem(li) || !checkItem(li.previousElementSibling) || !editorRef?.contains(li)) return;
    setBox(li, true);
    if (!li.textContent!.trim()) sel!.collapse(li.childNodes[1], 1); // the caret was before the box
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    // Submit (Enter/Ctrl+Enter), close (Escape) and suggestion picks read the
    // body synchronously — hand them what is on screen.
    if (e.key === "Enter" || e.key === "Escape") flushEcho();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      // Only keydown can tell Ctrl+Shift+V from Ctrl+V; the paste event can't.
      if (k === "v") plainPaste = e.shiftKey;
      if (k === "z" || k === "y") {
        e.preventDefault();
        k === "y" || e.shiftKey ? redo() : undo();
        return;
      }
      if ((k === "f" || k === "h") && !e.shiftKey && canFind()) {
        e.preventDefault();
        openFind(k === "h");
        return;
      }
    }
    if (mod) {
      // Typing before the shortcut becomes its own undo step, not part of it.
      flushEcho();
      if (toolbarShortcut?.(e)) { e.preventDefault(); return; }
    }
    if (editorRef?.contains(e.target as Node) && handleListTab(e)) return;
    if (e.key === "Enter" && !e.shiftKey && !mod && editorRef?.contains(e.target as Node) && checklistEnter(e)) return;
    if (e.key === "Enter" && !e.shiftKey && !mod && editorRef?.contains(e.target as Node) && !props.onEnter && quoteEnter()) { e.preventDefault(); return; }
    if (
      e.key === "Enter" && !e.shiftKey && !mod && editorRef?.contains(e.target as Node) &&
      isFeatureEnabled("spa_autoformat") && autoFormatRule(editorRef, flushEcho)
    ) {
      e.preventDefault();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && props.onEnter?.()) {
      e.preventDefault();
      return;
    }
    if (
      props.capabilities.submitOnCtrlEnter &&
      e.key === "Enter" &&
      (e.ctrlKey || e.metaKey)
    ) {
      e.preventDefault();
      props.onCtrlEnter?.();
    }
  };

  // ── Image resize popup ─────────────────────────────────────────────────────
  // Click an image in the WYSIWYG → floating popup with preset sizes and a
  // px-width input. Only width is written (height cleared), so the aspect
  // ratio is always preserved; htmlToSource serializes it as [img width='N'].
  const [imgSel, setImgSel] = createSignal<{ el: HTMLImageElement; rect: DOMRect } | null>(null);
  const [widthVal, setWidthVal] = createSignal("");
  const [altVal, setAltVal] = createSignal("");
  let popupRef: HTMLDivElement | undefined;

  const onEditorClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    // Never follow a link from the edit surface. Every photo form wraps its
    // image in [zrl=…] → <a target="_blank"> (bbcode.ts), and link activation
    // is the click's default action even inside a contenteditable. Guarding
    // the <img> alone isn't enough: the anchor is inline, so its hit area is
    // the image's width by the whole line box, and a click in the leading
    // below the image lands on the anchor with the image never targeted.
    // Following any link mid-edit would lose the draft, so this covers [url]
    // and [zrl] text links too — the preview tab is where links are live.
    if (t.closest("a")) e.preventDefault();
    if (t instanceof HTMLImageElement && !t.closest(".bb-share-embed, .bb-card-embed-wrap")) {
      setWidthVal(String(parseInt(t.style.width, 10) || Math.round(t.getBoundingClientRect().width)));
      setAltVal(t.alt === "Image/photo" ? "" : t.alt);
      setImgSel({ el: t, rect: t.getBoundingClientRect() });
    } else {
      setImgSel(null);
    }
  };

  const onDocClick = (e: MouseEvent) => {
    const sel = imgSel();
    if (!sel) return;
    const t = e.target as Node;
    if (t !== sel.el && !popupRef?.contains(t)) setImgSel(null);
  };
  document.addEventListener("click", onDocClick);
  onCleanup(() => document.removeEventListener("click", onDocClick));

  // width = null resets to the image's natural size
  const applyImgWidth = (w: number | null) => {
    const sel = imgSel();
    if (!sel) return;
    if (w === null) {
      sel.el.style.removeProperty("width");
    } else {
      sel.el.style.width = `${Math.max(16, Math.round(w))}px`;
    }
    sel.el.style.removeProperty("height");
    setWidthVal(String(Math.round(sel.el.getBoundingClientRect().width)));
    onEditorInput();
  };

  // ── Image alignment ───────────────────────────────────────────────────────
  // Left/right float the image (text wraps; core's legacy float form, see
  // elementBBCode imgBBCode). Centre puts it on its own line in a centred
  // block, which htmlToSource writes as [center]. A photo link's <a> wrapper
  // moves with its image.
  type ImgAlign = "none" | "left" | "center" | "right";
  const imgBox = (img: HTMLImageElement): Element => {
    const a = img.parentElement;
    return a?.tagName === "A" && a.textContent?.replace(/[\s\u200B]/g, "") === "" && a.querySelectorAll("img").length === 1 ? a : img;
  };
  const centreWrap = (box: Element): HTMLElement | null => {
    const p = box.parentElement;
    if (!p || p === editorRef || !/^(DIV|P|CENTER)$/.test(p.tagName)) return null;
    if (p.tagName !== "CENTER" && p.style.textAlign !== "center") return null;
    const others = Array.from(p.childNodes).filter((n) => n !== box && (n.nodeType !== 3 || n.textContent!.replace(/[\s\u200B]/g, "")));
    return others.length ? null : p;
  };
  const imgAlign = (img: HTMLImageElement): ImgAlign => {
    const f = img.style.float;
    if (f === "left" || f === "right") return f;
    return centreWrap(imgBox(img)) ? "center" : "none";
  };
  const applyImgAlign = (kind: ImgAlign) => {
    const sel = imgSel();
    if (!sel) return;
    const img = sel.el;
    const box = imgBox(img);
    img.style.removeProperty("float");
    const wrap = centreWrap(box);
    if (wrap && kind !== "center") wrap.replaceWith(box);
    if (kind === "left" || kind === "right") img.style.float = kind;
    if (kind === "center" && !wrap) {
      const d = document.createElement("div");
      d.style.textAlign = "center";
      box.replaceWith(d);
      d.appendChild(box);
    }
    setImgSel({ el: img, rect: img.getBoundingClientRect() });
    onEditorInput();
  };

  const applyImgAlt = (text: string) => {
    const sel = imgSel();
    if (!sel) return;
    // Alt ends up in a single-line [img alt="..."] tag, so collapse any
    // newlines from the textarea into spaces before writing it back.
    sel.el.alt = text.trim().replace(/\s+/g, " ");
    props.onImageAlt?.(sel.el.getAttribute("src") ?? "", sel.el.alt);
    onEditorInput();
  };

  const popupStyle = () => {
    const r = imgSel()!.rect;
    // Above the image unless that would leave the viewport — then below it.
    return r.top > 72
      ? { left: `${Math.max(8, r.left)}px`, top: `${r.top - 8}px`, transform: "translateY(-100%)" }
      : { left: `${Math.max(8, r.left)}px`, top: `${r.bottom + 8}px` };
  };

  // dt.files misses some sources (e.g. certain Linux clipboard managers),
  // so fall back to scanning items for file entries.
  const filesOf = (dt: DataTransfer) =>
    dt.files.length
      ? Array.from(dt.files)
      : Array.from(dt.items)
          .filter((i) => i.kind === "file")
          .map((i) => i.getAsFile())
          .filter((f): f is File => f !== null);

  // Dropping a file onto a contenteditable inlines it as base64 by default;
  // route it through the same upload path as a paste instead. Non-file drops
  // (text, a link, HTML from another page) keep the browser default.
  const handleDrop = (e: DragEvent) => {
    const dt = e.dataTransfer;
    if (!dt) return;
    const files = filesOf(dt);
    if (files.length === 0) return;
    // Swallowed even with no handler (remote commenters can't upload — they
    // have no local nick to wall_attach against): the default would inline
    // the file as base64 instead, which is worse than nothing.
    e.preventDefault();
    props.onPasteFiles?.(files);
  };

  const handlePaste = (e: ClipboardEvent) => {
    const dt = e.clipboardData;
    if (!dt) return;
    const pastedFiles = filesOf(dt);
    if (pastedFiles.length > 0) {
      // Same as handleDrop: consumed even when nobody handles files, or the
      // browser inlines a base64 data: URI instead.
      e.preventDefault();
      props.onPasteFiles?.(pastedFiles);
      return;
    }

    // A pasted [share=<id>][/share] token needs the same expand-to-embed
    // pass seedEditor runs on mount — plain text insertion leaves the
    // literal bbcode sitting in the DOM until something else forces a full
    // re-render (e.g. switching to the source tab and back).
    const text = dt.getData("text/plain");
    if (tab() === "wysiwyg" && editorRef && text && (/\[share[=\s][\s\S]*?\[\/share\]/i.test(text) || /\[card[=\s][\s\S]*?\[\/card\]/i.test(text))) {
      e.preventDefault();
      document.execCommand("insertText", false, text);
      cancelEcho();
      const next = htmlToSource(editorRef.innerHTML, mime(), bbOk());
      editorRef.innerHTML = padTrailingBlock(sourceToHtml(next, mime()));
      domSig = `${mime()} ${next}`;
      hydrateEmbeds(editorRef);
      const range = document.createRange();
      const sel = window.getSelection();
      range.selectNodeContents(editorRef);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
      props.onInput(next);
      return;
    }

    // Rich text: rebuilt from structure only (core/pasteClean.ts), so a paste
    // brings its bold and lists but not its fonts and colours. Ctrl+Shift+V
    // is plain text, as everywhere else.
    const plain = plainPaste;
    plainPaste = false;
    const html = dt.getData("text/html");
    // A URL pasted over selected text links the text instead of replacing it.
    const url = text.trim();
    if (tab() === "wysiwyg" && editorRef && !plain && /^https?:\/\/\S+$/i.test(url) && !window.getSelection()?.isCollapsed) {
      e.preventDefault();
      document.execCommand("createLink", false, normalizeUrl(url));
      return;
    }
    if (tab() === "wysiwyg" && editorRef) {
      if (plain) {
        e.preventDefault();
        document.execCommand("insertText", false, text);
        return;
      }
      if (!html || isInternalPaste(html)) return;
      e.preventDefault();
      document.execCommand("insertHTML", false, cleanPastedHtml(html));
      return;
    }
    // Source tab: the same cleaned structure, spelled in the body's format —
    // a pasted bold word arrives as [b]word[/b] / **word**. Plain text has no
    // spelling for any of it, so the textarea's own paste stands.
    const ta = textareaRef;
    if (!ta || plain || !html || mime() === "text/plain" || isInternalPaste(html)) return;
    const cleaned = cleanPastedHtml(html);
    if (!/<[a-z]/i.test(cleaned)) return; // nothing but text: default paste is the same
    e.preventDefault();
    const insert = htmlToSource(cleaned, mime(), bbOk()).trim();
    const { selectionStart: a, selectionEnd: b, value } = ta;
    props.onInput(value.slice(0, a) + insert + value.slice(b));
    ta.setSelectionRange(a + insert.length, a + insert.length);
  };
  let plainPaste = false;

  // Every composer gets the tab bar (write/source) except chat's plain input.
  //
  // This wrapper must not be flex-shrunk: it doesn't clip (no overflow-clip
  // here), so a shrunk box still paints its toolbar at full size while the
  // NEXT SIBLING (AttachmentBar) is positioned by the shrunk nominal size —
  // and the two visually overlap. `shrink-0` prevents exactly that.
  //
  // It deliberately carries no min-height of its own. The surface below
  // already has `min-height: minH()`, and because the surface is
  // overflow-y-auto its automatic minimum size is 0 — so this box's `auto`
  // minimum resolves to "surface floor + the toolbar's real height", which is
  // precisely the wanted height. The previous code instead reserved
  // `minH + 150px`, a hand-picked worst-case toolbar allowance; whenever the
  // toolbar rendered shorter than 150px (i.e. nearly always) and the surface
  // was capped before it could absorb the difference, the remainder showed as
  // dead space under the toolbar.
  //
  // In fill mode the bounded ancestor supplies the height instead, so the
  // wrapper grows rather than sizing to content.
  return (
    <div
      ref={wrapperEl}
      class={`rich-editor flex flex-col ${props.fill ? "flex-1 min-h-0" : "shrink-0"}`}
    >
      {/* finding() first: editorRef is a plain variable, undefined on the
          first run (the surface mounts below), and short-circuiting before
          the signal left the Show subscribed to nothing that ever opens it. */}
      <Show when={finding() && canFind() && editorRef ? finding() : null}>
        {(f) => (
          <FindReplace
            surface={editorRef!}
            initial={f().initial}
            focusReplace={f().focusReplace}
            onChange={() => onEditorInput()}
            onClose={closeFind}
          />
        )}
      </Show>
      {/* The typing surface, with the zen toggle floating over its bottom-right
          corner (shell-hosted composers only — zen means nothing elsewhere). */}
      <div class={`relative flex ${props.surfaceTrailing ? "flex-row items-end rounded-t-lg bg-elevated" : "flex-col"} ${surfaceGrowClass()}`}>
      {/* ── WYSIWYG surface ───────────────────────────────── */}
      <Show when={tab() === "wysiwyg"}>
        <div
          ref={seedEditor}
          contenteditable
          lang={textLang()}
          spellcheck
          role="textbox"
          aria-multiline="true"
          aria-label={props.placeholder ?? t("editor.write_placeholder")}
          dir="ltr"
          onInput={(e) => onEditorInput(e as InputEvent)}
          onBeforeInput={onBeforeInput}
          onKeyDown={handleKeyDown}
          onChange={onEditorChange}
          onPaste={handlePaste}
          onDrop={handleDrop}
          onClick={onEditorClick}
          onBlur={onEditorBlur}
          onFocus={onEditorFocus}
          data-placeholder={props.placeholder ?? t("editor.write_placeholder")}
          style={{ "min-height": surfaceMinH(), "max-height": maxH() }}
          class={`${surfaceGrowClass()} min-w-0 overflow-y-auto ${surfaceSkin()} p-3 outline-none text-sm text-txt
                 ${POST_PROSE} prose-p:my-1
                 [&_img]:max-w-full [&_img]:h-auto
                 empty:before:content-[attr(data-placeholder)]
                 empty:before:text-muted empty:before:pointer-events-none
                 ${props.resizable ? "resize-y" : ""}`}
        />
      </Show>

      {/* ── Source textarea ───────────────────────────────── */}
      <Show when={tab() === "source"}>
        <textarea
          ref={textareaRef}
          value={props.body}
          readonly={coediting() && !props.collab!.writable()}
          onInput={onTextareaInput}
          lang={textLang()}
          onBeforeInput={onBeforeInput}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onDrop={handleDrop}
          style={{ "min-height": surfaceMinH(), "max-height": maxH() }}
          class={`${surfaceGrowClass()} min-w-0 overflow-y-auto ${surfaceSkin()} w-full p-3 text-sm font-mono text-txt outline-none ${props.resizable ? "resize-y" : "resize-none"}`}
          placeholder={t("editor.source_placeholder")}
          aria-label={props.placeholder ?? t("editor.write_placeholder")}
        />
      </Show>
        <Show when={zenOffered()}>
          <div class="absolute bottom-2 right-4 z-10 rounded-full bg-surface/80 backdrop-blur-sm ring-1 ring-rim shadow-sm">
            <ZenToggleButton />
          </div>
        </Show>
        <Show when={props.surfaceTrailing}>
          <div class="shrink-0 p-2">{props.surfaceTrailing}</div>
        </Show>
      </div>

      {/* Co-editing: a shared draft, and who else is in it. */}
      <Show when={coediting() && (!props.collabOwn || props.collab!.peers().length > 0)}>
        <div role="status" class="shrink-0 flex items-start gap-2 px-3 py-1 text-xs text-muted bg-elevated">
          <span aria-hidden="true" class="mt-1 size-2 shrink-0 rounded-full bg-success" />
          <span>
            {props.collabOwn
              ? t("editor.coedit_own")
              : props.collab!.peers().length
              ? t("editor.coedit_with", { names: props.collab!.peers().map((p) => p.name).join(", ") })
              : t("editor.coedit_live")}
          </span>
        </div>
      </Show>

      {/* Counts + source toggle, tucked between the typing surface and the
           toolbar so every composer shows them in the same place. */}
      <Show when={!props.hideStats}>
      <div class={`shrink-0 px-2 pb-1 ${props.capabilities.toolbar === "none" ? "" : "bg-elevated"}`}>
        <EditorStats
          words={() => countWords(props.body)}
          chars={() => props.body.length}
          tab={tab()}
          onToggleTab={toggleTab}
          canWysiwyg={toggleOffered()}
        />
      </div>
      </Show>

      {/* ── Unified toolbar (wysiwyg + source tabs) — docked at the bottom
           of the surface so it stays visible while the surface above it
           scrolls internally past long content. ── */}
      <Show when={props.capabilities.toolbar !== "none"}>
      <EditorToolbar
        level={props.capabilities.toolbar}
        latexMode={props.capabilities.latexMode}
        insertPicker={props.capabilities.insertPicker}
        contentList={props.capabilities.contentList}
        photoGrid={props.capabilities.photoGrid}
        tab={tab()}
        mimetype={mime()}
        bbcodeFallback={props.capabilities.bbcodeFallback}
        attach={props.attach}
        editorRef={() => editorRef}
        textareaRef={() => textareaRef}
        onSourceChange={(v) => { props.onInput(v); }}
        trailing={props.toolbarTrailing}
        history={historyApi}
        onFind={canFind() ? () => openFind() : undefined}
        bindShortcuts={(fn) => { toolbarShortcut = fn; }}
      />
      </Show>

      <Show when={tab() === "wysiwyg" && linkEl()}>
        {(a) => (
          <LinkPopover
            el={a()}
            onChange={() => { caretInto(a()); onEditorInput(); }}
            onClose={() => setLinkEl(null)}
          />
        )}
      </Show>
      <Show when={tab() === "wysiwyg" && !linkEl() && tableCell()}>
        {(c) => <TableTools cell={c()} onChange={onTableChange} />}
      </Show>

      {/* ── Image resize popup ───────────────────────────── */}
      <Show when={imgSel()}>
        <Portal mount={topLayer()}>
          <div
            ref={popupRef}
            class="fixed z-[70] flex flex-col gap-1.5 px-2 py-1.5 rounded-lg border border-rim
                   bg-surface shadow-xl"
            style={popupStyle()}
            onMouseDown={(e) => {
              // Keep focus (and thus the live DOM) in the editor for the
              // buttons; the width/alt fields still need to take it.
              const tag = (e.target as HTMLElement).tagName;
              if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault();
            }}
          >
            <div class="flex items-center gap-1">
              <For each={[25, 50, 75] as const}>
                {(pct) => (
                  <Button variant="ghost" size="sm" onClick={() => {
                      const el = imgSel()!.el;
                      const base = el.naturalWidth || el.getBoundingClientRect().width;
                      applyImgWidth((base * pct) / 100);
                    }}>
                    {pct}%
                  </Button>
                )}
              </For>
              <Button variant="ghost" size="sm" onClick={() => applyImgWidth(null)}>
                100%
              </Button>
              <span class="w-px h-4 bg-rim mx-0.5" />
              <For each={[
                ["none", TbOutlineFloatNone, "img_align_inline"],
                ["left", TbOutlineFloatLeft, "img_align_left"],
                ["center", TbOutlineFloatCenter, "img_align_center"],
                ["right", TbOutlineFloatRight, "img_align_right"],
              ] as const}>
                {([kind, Icon, key]) => (
                  <IconButton label={t(`editor.${key}`)} size="sm" pressed={imgAlign(imgSel()!.el) === kind}
                    onClick={() => applyImgAlign(kind)}>
                    <Icon class="w-4 h-4" />
                  </IconButton>
                )}
              </For>
              <span class="w-px h-4 bg-rim mx-0.5" />
              <Input size="sm" class="w-16" type="number" min="16" title={t("editor.img_width")} value={widthVal()} onInput={(e) => setWidthVal(e.currentTarget.value)} onChange={(e) => {
                  const w = parseInt(e.currentTarget.value, 10);
                  if (w > 0) applyImgWidth(w);
                }} onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const w = parseInt(widthVal(), 10);
                    if (w > 0) applyImgWidth(w);
                  }
                }} />
              <span class="text-[0.625rem] text-muted">px</span>
            </div>
            <Textarea size="sm" class="w-full min-w-[220px] resize-none" placeholder={t("editor.img_alt")} title={t("editor.img_alt")} rows={4} value={altVal()} onInput={(e) => setAltVal(e.currentTarget.value)} onChange={(e) => applyImgAlt(e.currentTarget.value)} onKeyDown={(e) => {
                if (isAction(e, "composer.send")) {
                  e.preventDefault();
                  applyImgAlt(altVal());
                }
              }} />
          </div>
        </Portal>
      </Show>

    </div>
  );
}
