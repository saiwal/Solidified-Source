import { createSignal, lazy, onCleanup, Show, Loading } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { EditorCapabilities, LatexInsertMode, MimeType, ToolbarLevel } from "../types/editor.types";
import type { AttachmentActions } from "../attachments/useAttachmentActions";
import { persistedSignal, boolFlag } from "@utsukta/spa-core/lib/persisted";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdOutlineAccount_tree, MdOutlineAttach_file, MdOutlineChecklist, MdOutlineFormat_list_bulleted, MdOutlineFormat_list_numbered, MdOutlineFind_replace, MdOutlineBrush, MdOutlineChevron_right, MdOutlineCode, MdOutlineFont_download, MdOutlineFormat_bold, MdOutlineFormat_clear, MdOutlineFormat_color_text, MdOutlineFormat_italic, MdOutlineFormat_quote, MdOutlineFormat_size, MdOutlineFormat_strikethrough, MdOutlineFormat_underlined, MdOutlineFunctions, MdOutlineHighlight, MdOutlineHorizontal_rule, MdOutlineImage, MdOutlineLink, MdOutlineMap, MdOutlinePhoto_camera, MdOutlineRedo, MdOutlineSubscript, MdOutlineSuperscript, MdOutlineLibrary_add, MdOutlineTable_chart, MdOutlineTitle, MdOutlineUndo, MdOutlineVisibility_off } from "solid-icons/md";
import EmojiPicker from "../emoji/EmojiPicker";
import { ColorPicker, OptionMenu, PromptPanel, SIZE_OPTIONS, FONT_OPTIONS } from "./ToolbarPickers";
import type { EmojiEntry } from "@utsukta/spa-core/store/emoji-store";
import { emojiEntryToImg } from "@utsukta/spa-core/lib/emojify";
import ListToolDropdown from "../components/ListToolDropdown";
import SelectionBubble from "./SelectionBubble";
import SlashMenu, { filterSlash, type SlashItem } from "./SlashMenu";
import HeadingToolDropdown from "../components/HeadingToolDropdown";
import OutlineDropdown, { headingCount } from "../components/OutlineDropdown";
import { isLocalUser } from "@utsukta/spa-core/store/auth-store";
import { compactCardEmbed, compactShareEmbed, hydrateCardEmbeds, hydrateShareEmbeds } from "./sourceToHtml";
import { currentNick } from "@utsukta/spa-core/store/auth-store";
import { insertKinds, type InsertKind, type OwnItem } from "../insert/kinds";
import { embedKey, shareToken, type EmbedView } from "../insert/embedTokens";
import { variantSrc, type Photo } from "@/modules/photos/api/api";
import { useInstalledApps, useNavData } from "@utsukta/spa-core/store/nav-store";
import { isModuleActive } from "@utsukta/spa-core/module-registry";
import { disabledFrontendModules } from "@utsukta/spa-core/store/disabled-frontend-modules";
import { escapeHtml, fetchLinkMeta, linkMetaToBbcode, linkMetaToHtml } from "../lib/linkMeta";
import { bbAlt, bbcodeToInsert, readAlt } from "../attachments/insertHelpers";
import { bbcodeToHtml } from "@utsukta/spa-core/lib/bbcode";
import { bbText } from "@utsukta/spa-core/lib/bbcode-text";
import { isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { normalizeMime } from "@utsukta/spa-core/lib/mimetypes";
import type { DiagramInsert } from "../diagram/DiagramComposerModal";
import { diagramKind } from "../diagram/renderMermaidImage";
import * as ops from "./blockOps";
import { spell, bbcodeTokensWork, linkText, type Kind } from "./markup";
import { Spinner } from "@ui/Spinner";
import { IconButton } from "@ui/Button";
import { helpable } from "@utsukta/spa-core/lib/helpable";

const LatexComposerModal = lazy(() => import("../latex/LatexComposerModal"));
const DiagramComposerModal = lazy(() => import("../diagram/DiagramComposerModal"));
import { listHref, type ListConfig } from "@/shared/views/content-list/config";
import { useListTitle } from "@/shared/views/content-list/ContentListForm";
const InsertPickerModal = lazy(() => import("../insert/InsertPickerModal"));
const ExcalidrawComposerModal = lazy(() => import("../excalidraw/ExcalidrawComposerModal"));
const MapPickerModal = lazy(() => import("../map/MapPickerModal"));

interface Props {
  level: ToolbarLevel;
  latexMode: LatexInsertMode;
  /** "Insert from your channel" — see EditorCapabilities. */
  insertPicker?: EditorCapabilities["insertPicker"];
  contentList?: boolean;
  photoGrid?: boolean;
  tab: "wysiwyg" | "source";
  /** Source format, so the source tab spells a format the way that format does. */
  mimetype?: MimeType;
  /** EditorCapabilities.bbcodeFallback — see core/markup.ts. */
  bbcodeFallback?: boolean;
  editorRef: () => HTMLDivElement | undefined;
  textareaRef: () => HTMLTextAreaElement | undefined;
  onSourceChange: (v: string) => void;
  /** Upload / browse / camera, owned by the composer (useAttachmentActions).
   *  Given, the three buttons render here immediately before Insert link;
   *  omitted, AttachmentBar keeps them in its own row. */
  attach?: AttachmentActions;
  /** Buttons pinned to the row's right end — the quick composer's clear and
   *  open-in-full, which would otherwise need a second row of their own. */
  trailing?: JSX.Element;
  /** RichEditor's undo stack (core/editHistory.ts); buttons on full bars only. */
  history?: { undo: () => void; redo: () => void; canUndo: () => boolean; canRedo: () => boolean };
  /** Hands RichEditor the shortcut matcher, which it runs on the surfaces'
   *  keydown. Returns true when the key was a shortcut and has been applied. */
  bindShortcuts?: (fn: (e: KeyboardEvent) => boolean) => void;
  /** Opens RichEditor's find & replace bar; omitted where it isn't offered. */
  onFind?: () => void;
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent);

/**
 * Whether the toolbar's second tier is unfolded. Persisted and shared by every
 * editor on the page: it is a preference ("I want the full bar"), not per-
 * composer state, and a writer who opens it once should not have to keep
 * re-opening it. The basics alone fit one row on a phone, which is the point.
 */
const [toolsOpen, setToolsOpen] = persistedSignal(
  "hz-editor-tools-open",
  false,
  boolFlag.parse,
  boolFlag.format,
);

export default function EditorToolbar(props: Props) {
  const { t } = useI18n();
  const [latexOpen, setLatexOpen] = createSignal(false);
  // True while the insert-URL button is scraping the pasted URL.
  const [linkLoading, setLinkLoading] = createSignal(false);
  // null = closed; "all" or the kind the picker starts on.
  const [insertOpen, setInsertOpen] = createSignal<InsertKind | "all" | null>(null);
  const [excalidrawOpen, setExcalidrawOpen] = createSignal(false);
  const [diagramOpen, setDiagramOpen] = createSignal(false);
  const [mapOpen, setMapOpen] = createSignal(false);
  const installedApps = useInstalledApps();
  const navData = useNavData();
  const showInsert = () => !!props.insertPicker && isLocalUser();
  const canEmbed = () => props.insertPicker === "embed" && bbTokens();
  const showExcalidraw = () => bbTokens() && isModuleActive("excalidraw", installedApps(), disabledFrontendModules());
  // Both are Settings → Features → Editor toggles (SpaFeatures.php).
  // LaTeX "image" mode inserts an [img] block — bbcode, so it shows only
  // where bbcode is still expanded; "live" mode is plain $…$ text.
  const showLatex = () => isFeatureEnabled("spa_latex") && (props.latexMode === "live" || bbTokens());
  // Image mode inserts bbcode ([img] + [open]); live mode a code block,
  // which text/plain can't spell.
  const showDiagram = () =>
    isFeatureEnabled("spa_diagrams") &&
    (props.latexMode === "live" ? can("codeblock") : bbTokens());
  // navData().osm is null unless the core openstreetmap addon is enabled
  // site-wide; without it the tile server isn't in the page's frame-src.
  const showMap = () =>
    !!navData()?.osm && bbTokens() &&
    isModuleActive("openstreetmap", installedApps(), disabledFrontendModules());

  const isSource  = () => props.tab === "source";
  // What the current format spells, and what it cannot spell at all. The whole
  // table lives in core/markup.ts — see there for why markdown sometimes falls
  // back to bbcode and sometimes to inline HTML.
  const fallback = () => props.bbcodeFallback ?? true;
  const sp = (kind: Kind, arg?: string) => spell(kind, props.mimetype, fallback(), arg);
  /** False hides the button: this format has no way to say it. */
  const can = (kind: Kind) => sp(kind) !== null;
  /** Whether a raw bbcode token would still be expanded (latex/card/map/draw). */
  const bbTokens = () => bbcodeTokensWork(props.mimetype, fallback());
  const isComment = () => props.level === "comment";
  const isQuick   = () => props.level === "quick";
  const isFull    = () => props.level === "full";
  /** Levels that render one row: inline marks, and for "quick" link + emoji. */
  const isCompact = () => isComment() || isQuick();

  // ── WYSIWYG helpers ──────────────────────────────────────────────────────

  // Opening a toolbar dropdown/modal (the emoji picker's autofocused search
  // box, a lazy modal) blurs the contenteditable and drops its selection, so
  // a later el.focus() drops the caret at the start and everything inserts
  // there. Remember the last in-editor range and put it back before exec'ing.
  let lastRange: Range | null = null;
  const inEditor = (r: Range) => props.editorRef()?.contains(r.commonAncestorContainer) ?? false;
  // Which inline marks the caret currently sits in, so the toolbar can show
  // what you are typing in — the two dropdowns already do this (see
  // ListToolDropdown/HeadingToolDropdown); the inline buttons showed nothing.
  const [marks, setMarks] = createSignal<Record<string, boolean>>({});
  // Which element (or inline style) actually carries each mark. Deliberately
  // not document.queryCommandState(): that answers with the *computed* style
  // at the caret, so anything the prose stylesheet renders bold or underlined
  // lit the buttons up — a link (Tailwind Typography gives `a` font-weight 500
  // and an underline) or a heading, with no <b>/<u> anywhere in the markup.
  const MARK_TAGS: Record<string, string> = {
    bold:          "b,strong",
    italic:        "i,em",
    underline:     "u,ins",
    strikeThrough: "s,strike,del",
    superscript:   "sup",
    subscript:     "sub",
    code:          "code:not(pre code)",
    // Not a toolbar toggle (the colour panel is), but it is a mark that lives
    // on an element, so clearing it is the same operation — see unwrapMark.
    highlight:     "mark",
  };
  const MARK_CSS: Record<string, (s: CSSStyleDeclaration) => boolean> = {
    // execCommand emits a styled <span> instead of a tag when styleWithCSS is
    // on, which some browsers default to — read those off the element's own
    // style attribute, never the cascade.
    bold:          (st) => st.fontWeight === "bold" || Number(st.fontWeight) >= 600,
    italic:        (st) => st.fontStyle === "italic",
    underline:     (st) => st.textDecorationLine.includes("underline"),
    strikeThrough: (st) => st.textDecorationLine.includes("line-through"),
    highlight:     (st) => !!st.backgroundColor && st.backgroundColor !== "transparent",
  };
  const hasMark = (el: Element, mark: string) =>
    el.matches(MARK_TAGS[mark]) || !!MARK_CSS[mark]?.((el as HTMLElement).style);

  /** The nearest element carrying `mark`, or null — the thing a click clears. */
  const markElement = (from: Node, mark: string, stop: HTMLElement) => {
    let el: HTMLElement | null =
      from.nodeType === Node.ELEMENT_NODE
        ? (from as HTMLElement)
        : from.parentElement;
    while (el && stop.contains(el)) {
      if (hasMark(el, mark)) return el;
      el = el.parentElement;
    }
    return null;
  };

  /**
   * The node a selection's marks are read from. A selection dragged from the
   * end of the text before a bold word starts *outside* it, so step to the
   * first text the range actually covers.
   */
  const probe = (r: Range): Node => {
    const n = r.startContainer;
    if (r.collapsed) return n;
    const w = document.createTreeWalker(r.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (r.intersectsNode(t) && !(t === n && r.startOffset === t.textContent!.length) && t.textContent) return t;
    }
    return n;
  };
  const markAt = (mark: string) => {
    const surface = props.editorRef();
    const sel = window.getSelection();
    return surface && sel?.rangeCount ? markElement(probe(sel.getRangeAt(0)), mark, surface) : null;
  };

  /** Run a DOM edit (blockOps.ts) on the editor's selection. */
  const edit = (fn: (m: ops.Markers, surface: HTMLElement) => void) => {
    const surface = focusEditor();
    if (!surface) return;
    ops.editSurface(surface, (m) => fn(m, surface));
    // selectionchange is async; a second action in the same tick needs this now.
    const sel = window.getSelection();
    if (sel?.rangeCount) lastRange = sel.getRangeAt(0).cloneRange();
  };

  /** Take one mark off the selection, keeping any other style its element carries. */
  const strip = (m: ops.Markers, surface: HTMLElement, mark: string) =>
    ops.stripMark(surface, m, (el) => hasMark(el, mark), (el) => {
      if (mark !== "highlight" || el.matches(MARK_TAGS[mark])) return false;
      el.style.removeProperty("background-color");
      return !!el.getAttribute("style") || el.nodeName === "FONT";
    });

  /**
   * With the caret in a mark and nothing selected: in the middle of it, clear
   * the whole run the lit button stands for; at its end, stop — what is typed
   * next is plain, and what was just typed stays marked (Ctrl+B, word, Ctrl+B).
   * Returns false when the caret isn't on that mark.
   */
  const leaveMark = (mark: string, cmd?: string) => {
    if (!focusEditor()) return false;
    const holder = markAt(mark);
    if (!holder) return false;
    const sel = window.getSelection()!;
    const rest = document.createRange();
    rest.selectNodeContents(holder);
    rest.setStart(sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset);
    if (rest.toString().replace(/\u200B/g, "")) {
      edit(() => holder.replaceWith(...Array.from(holder.childNodes)));
      return true;
    }
    if (cmd) document.execCommand(cmd);
    else {
      // execCommand doesn't know this one is on (the stylesheet resets <sup>'s
      // alignment, and <del>/<code> aren't its own tags): step out by hand.
      const anchor = document.createTextNode(ZWSP);
      holder.after(anchor);
      sel.collapse(anchor, 1);
      lastRange = sel.getRangeAt(0).cloneRange();
    }
    setMarks((m) => ({ ...m, [mark]: false }));
    return true;
  };

  /** No selection — the caret is just sitting somewhere. */
  const caretOnly = () => !editorHasSelection();

  const trackSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const r = sel.getRangeAt(0);
    if (!inEditor(r)) return;
    // Only while the surface has focus, as in RichEditor's trackCaret: the
    // blur pass's innerHTML swap collapses the selection to the start, and the
    // selectionchange it queues would record that as the insert position.
    if (!props.editorRef()?.contains(document.activeElement)) return;
    lastRange = r.cloneRange();
    const surface = props.editorRef();
    if (!surface) return;
    setMarks(
      Object.fromEntries(
        Object.keys(MARK_TAGS).map((m) => [m, !!markElement(probe(r), m, surface)]),
      ),
    );
    trackBubble(r);
    setHeadings(headingCount(surface));
  };
  document.addEventListener("selectionchange", trackSelection);
  onCleanup(() => document.removeEventListener("selectionchange", trackSelection));

  // How many headings the surface has, refreshed with the caret — the
  // Contents button (OutlineDropdown) only earns its place from three.
  const [headings, setHeadings] = createSignal(0);

  // ── Selection bubble (SelectionBubble.tsx) ────────────────────────────────
  // Shown once a selection has settled — not on every step of a drag — and
  // gone the moment it collapses, focus leaves for anywhere but the bubble,
  // or the page scrolls (its position would be stale).
  const [bubble, setBubble] = createSignal<DOMRect | null>(null);
  let bubbleTimer: ReturnType<typeof setTimeout> | undefined;
  const trackBubble = (r: Range) => {
    clearTimeout(bubbleTimer);
    const start = r.startContainer.nodeType === Node.TEXT_NODE ? r.startContainer.parentElement : (r.startContainer as Element);
    if (isSource() || r.collapsed || !r.toString().trim() || start?.closest("pre, code, [contenteditable=false]")) {
      setBubble(null);
      return;
    }
    bubbleTimer = setTimeout(() => setBubble(r.getBoundingClientRect()), 150);
  };
  const hideBubble = () => { clearTimeout(bubbleTimer); setBubble(null); };
  const onFocusIn = (e: FocusEvent) => {
    const t = e.target as Element;
    if (!props.editorRef()?.contains(t) && !t.closest?.("[data-editor-popup]")) hideBubble();
  };
  document.addEventListener("focusin", onFocusIn);
  window.addEventListener("scroll", hideBubble, true);
  onCleanup(() => {
    clearTimeout(bubbleTimer);
    document.removeEventListener("focusin", onFocusIn);
    window.removeEventListener("scroll", hideBubble, true);
  });
  const bubbleItems = () => [
    can("b") && { label: withKeys(t("editor.bold"), "Mod+B"), icon: <MdOutlineFormat_bold class="w-4 h-4" />, onPress: bold, active: marks().bold },
    can("i") && { label: withKeys(t("editor.italic"), "Mod+I"), icon: <MdOutlineFormat_italic class="w-4 h-4" />, onPress: italic, active: marks().italic },
    can("s") && { label: withKeys(t("editor.strikethrough"), "Mod+Shift+X"), icon: <MdOutlineFormat_strikethrough class="w-4 h-4" />, onPress: strike, active: marks().strikeThrough },
    isFull() && can("code") && { label: withKeys(t("editor.code_block"), "Mod+E"), icon: <MdOutlineCode class="w-4 h-4" />, onPress: code, active: marks().code },
    isFull() && can("h") && { label: withKeys(t("editor.heading"), "Mod+Alt+2"), icon: <MdOutlineTitle class="w-4 h-4" />, onPress: () => heading("h2") },
    !isCompact() && can("quote") && { label: withKeys(t("editor.blockquote"), "Mod+Shift+9"), icon: <MdOutlineFormat_quote class="w-4 h-4" />, onPress: () => quote("") },
    isFull() && can("b") && { label: withKeys(t("editor.clear_formatting"), "Mod+\\"), icon: <MdOutlineFormat_clear class="w-4 h-4" />, onPress: clearFormatting },
  ].filter(Boolean) as { label: string; icon: JSX.Element; onPress: () => void; active?: boolean }[];

  const focusEditor = () => {
    const el = props.editorRef();
    if (!el) return undefined;
    // Still editing: the live selection is the truth. lastRange trails it by a
    // selectionchange, and re-adding it drops a style waiting for the next
    // character (Ctrl+B then Ctrl+I kept only the italic).
    const live = window.getSelection();
    if (document.activeElement === el && live?.rangeCount && inEditor(live.getRangeAt(0))) return el;
    el.focus();
    // Always put lastRange back. Refocusing a contenteditable whose selection
    // a panel input took over gives it back collapsed at the *start* in
    // Chrome, which still looks like a valid in-editor caret — so a check on
    // `cur` kept it, and inserts after a panel (quote author, link, media…)
    // landed at the start. lastRange is the latest in-editor selection: any
    // click or keystroke in the surface updates it, so this can't resurrect
    // one the user moved away from.
    if (lastRange?.startContainer.isConnected) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(lastRange);
    }
    return el;
  };

  /**
   * Whether the *editor's* selection covers any text.
   *
   * window.getSelection() reports the focused element, so while a PromptPanel
   * input has focus it describes that input, not the surface. lastRange is the
   * last range that was actually in the editor, so it answers for the caret
   * the user left behind — which is the one every insert acts on.
   */
  const editorHasSelection = () => {
    const sel = window.getSelection();
    const cur = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    return cur && inEditor(cur) ? !cur.collapsed : !!lastRange && !lastRange.collapsed;
  };

  const exec = (cmd: string, value?: string) => {
    if (!focusEditor()) return;
    document.execCommand(cmd, false, value);
  };

  /**
   * What a modal hands back, inserted once it is gone: while a <dialog> is
   * open the editor behind it is inert, so it takes neither focus nor commands.
   * RichEditor's onEditorFocus puts the caret back where it was.
   */
  const afterModal = <T,>(setOpen: (v: boolean) => void, insert: (v: T) => void) => (v: T) => {
    setOpen(false);
    setTimeout(() => insert(v));
  };

  const ZWSP = "\u200B";

  /** Markup as nodes, for ops.insertBlock. */
  const fragment = (html: string) => {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    return document.importNode(tpl.content, true);
  };
  const insertBlock = (html: string) => edit((m, s) => ops.insertBlock(s, m, fragment(html)));

  // ── Source helpers ───────────────────────────────────────────────────────

  const wrapSource = (open: string, close: string) => {
    const ta = props.textareaRef();
    if (!ta) return;
    const { selectionStart: s, selectionEnd: e, value } = ta;
    const sel = value.slice(s, e);
    props.onSourceChange(value.slice(0, s) + open + sel + close + value.slice(e));
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(s + open.length, s + open.length + sel.length);
    });
  };

  /**
   * Prefix every line the selection touches — markdown's block formats
   * (headings, quotes) are line prefixes, not wrappers.
   */
  const prefixSource = (prefix: string) => {
    const ta = props.textareaRef();
    if (!ta) return;
    const { value } = ta;
    const from = value.lastIndexOf("\n", ta.selectionStart - 1) + 1;
    const nl = value.indexOf("\n", ta.selectionEnd);
    const to = nl === -1 ? value.length : nl;
    const block = value.slice(from, to).split("\n").map((l) => prefix + l).join("\n");
    props.onSourceChange(value.slice(0, from) + block + value.slice(to));
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(from, from + block.length);
    });
  };

  const insertSource = (text: string) => {
    const ta = props.textareaRef();
    if (!ta) return;
    const { selectionStart: s, value } = ta;
    props.onSourceChange(value.slice(0, s) + text + value.slice(s));
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(s + text.length, s + text.length);
    });
  };

  // ── Button actions (branch on tab for mode-aware behavior) ───────────────

  /** Apply a format's spelling of `kind` to the source textarea. */
  const applySpell = (kind: Kind, arg?: string) => {
    const s = sp(kind, arg);
    if (!s) return;
    if ("text" in s) insertSource(s.text);
    else if ("prefix" in s) prefixSource(s.prefix);
    else wrapSource(s.open, s.close);
  };

  // Each: on a mark, take it off (see leaveMark for a bare caret); otherwise
  // the ordinary apply-to-the-selection command.
  const toggleMark = (mark: string) => {
    if (!focusEditor()) return;
    const holder = markAt(mark);
    const native = !holder || !/^(DEL|SUP|SUB)$/.test(holder.nodeName);
    if (caretOnly()) {
      if (leaveMark(mark, native ? mark : undefined)) return;
      document.execCommand(mark);
      // No selectionchange follows; light the button for what comes next.
      setMarks((m) => ({ ...m, [mark]: !m[mark] }));
      return;
    }
    if (holder) { edit((m, s) => strip(m, s, mark)); return; }
    // Super- and subscript replace each other.
    const other = mark === "superscript" ? "subscript" : mark === "subscript" ? "superscript" : "";
    if (other && markAt(other)) edit((m, s) => strip(m, s, other));
    exec(mark);
  };

  const bold      = () => isSource() ? applySpell("b") : toggleMark("bold");
  const italic    = () => isSource() ? applySpell("i") : toggleMark("italic");
  const underline = () => isSource() ? applySpell("u") : toggleMark("underline");
  const strike    = () => isSource() ? applySpell("s") : toggleMark("strikeThrough");
  const supMark   = () => isSource() ? applySpell("sup") : toggleMark("superscript");
  const subMark   = () => isSource() ? applySpell("sub") : toggleMark("subscript");

  // hiliteColor nests a second colour inside a loaded <mark>, and never toggles
  // off, so the old one goes first.
  const dropHighlight = () => {
    if (!focusEditor()) return;
    if (caretOnly()) leaveMark("highlight");
    else edit((m, s) => strip(m, s, "highlight"));
  };
  const highlight = (c: string) => {
    if (isSource()) { applySpell("mark", c); return; }
    if (!focusEditor()) return;
    if (!caretOnly()) dropHighlight();
    // Firefox only honours hiliteColor with CSS styling on; the resulting
    // <span style="background-color:…"> round-trips through htmlToSource the
    // same as <font>, so it's safe to leave the flag set for this one command.
    document.execCommand("styleWithCSS", false, "true");
    exec("hiliteColor", c);
    document.execCommand("styleWithCSS", false, "false");
  };
  /** The colour panel's "None" row. */
  const clearHighlight = () => { isSource() ? applySpell("markClear") : dropHighlight(); };

  const color = (c: string) =>
    isSource() ? applySpell("color", c) : exec("foreColor", c);

  const font = (f: string) =>
    isSource() ? applySpell("font", f) : exec("fontName", f);

  const size = (v: string) => {
    if (isSource()) {
      applySpell("size", v);
      return;
    }
    // execCommand only speaks the legacy 1-7 scale; htmlToSource maps the
    // resulting <font size> back through the same keyword table (its sizeMap),
    // so the round trip lands on the keyword the user picked.
    const map: Record<string, string> = {
      "xx-small": "1", "x-small": "2", "small": "2",
      "medium": "3", "large": "4", "x-large": "5", "xx-large": "6",
    };
    exec("fontSize", map[v] ?? "4");
  };

  /** Dissolve the quote the caret is in; false when there is none. */
  const unquote = () => {
    const surface = !isSource() && focusEditor();
    const start = surface && window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0).startContainer : null;
    const el = start && (start.nodeType === Node.TEXT_NODE ? start.parentElement : (start as Element));
    const q = surface && el ? ops.quoteAt(el, surface) : null;
    if (!q) return false;
    edit(() => ops.unwrapBlock(q));
    return true;
  };

  // The selected lines, quoted. An author gives [quote=Author]; an empty field
  // gives a plain quote.
  const quote = (author: string) => {
    if (isSource()) {
      applySpell(author ? "quoteAuthor" : "quote", author);
      return;
    }
    if (!author && unquote()) return;
    edit((m, s) => {
      const q = document.createElement("blockquote");
      ops.wrapBlock(s, m, q);
      if (!author) return;
      const label = document.createElement("span");
      label.className = "bb-quote";
      label.textContent = `${author} ${bbText().wrote}`;
      q.before(label);
    });
  };

  // Words within a line become inline code; a bare caret or several lines, a
  // code block. Either one again undoes it.
  const code = () => {
    if (isSource()) {
      const ta = props.textareaRef();
      const multi = !!ta && ta.value.slice(ta.selectionStart, ta.selectionEnd).includes("\n");
      applySpell(multi ? "codeblock" : "code");
      return;
    }
    if (!focusEditor()) return;
    if (markAt("code")) {
      if (caretOnly()) leaveMark("code");
      else edit((m, s) => strip(m, s, "code"));
      return;
    }
    const text = caretOnly() ? "" : window.getSelection()!.toString();
    edit((m, s) => {
      if (!text || text.trim().includes("\n") || m.start.closest("pre")) { ops.toggleCodeBlock(s, m); return; }
      const r = document.createRange();
      r.setStartAfter(m.start);
      r.setEndBefore(m.end);
      r.deleteContents();
      const c = document.createElement("code");
      c.textContent = text;
      r.insertNode(c);
      c.prepend(m.start);
      c.append(m.end);
      if (!c.nextSibling) c.after(ZWSP); // somewhere to go on typing
    });
  };

  const hr = () => isSource() ? applySpell("hr") : insertBlock("<hr>");

  const list = (kind: ops.ListKind) => {
    if (isSource()) { if (kind === "check") applySpell("checklist"); return; }
    edit((m, s) => ops.toggleList(s, m, kind));
  };

  const heading = (val: string) => {
    if (isSource()) {
      if (val !== "p") applySpell("h", val);
      return;
    }
    if (!focusEditor()) return;
    // Picking the level the caret is already in removes it —
    // queryCommandValue reports the current block tag ("h2", "p").
    const cur = (document.queryCommandValue("formatBlock") || "").toLowerCase();
    document.execCommand("formatBlock", false, cur === val ? "p" : val);
  };

  // Inline marks come off the selection (or the run the caret is in), and a
  // heading goes back to text. With a bare caret, so do the quote or code
  // block around it. Plain lines and lists are left as they are.
  const INLINE = "b,strong,i,em,u,ins,s,strike,del,sub,sup,mark,font,code:not(pre code),span[style]";
  const clearFormatting = () => {
    if (isSource() || !focusEditor()) return;
    const bare = caretOnly();
    edit((m, s) => {
      if (bare) {
        for (let el = m.start.parentElement; el && el !== s;) {
          const up: HTMLElement | null = el.parentElement;
          if (el.matches(INLINE)) el.replaceWith(...Array.from(el.childNodes));
          el = up;
        }
        const q = ops.quoteAt(m.start, s);
        if (m.start.closest("pre")) ops.toggleCodeBlock(s, m);
        if (q) ops.unwrapBlock(q);
      } else ops.stripMark(s, m, (el) => el.matches(INLINE));
      const r = document.createRange();
      r.setStartBefore(m.start);
      r.setEndAfter(m.end);
      s.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((h) => { if (r.intersectsNode(h)) ops.unwrapBlock(h); });
    });
  };

  // Linking selected text is "make this a link" and stays literal. With no
  // selection the user is dropping in a bare URL, so we scrape it (see
  // ../lib/linkMeta) and insert a title/thumbnail/quote preview instead.
  // A failed scrape degrades to the plain link the button always produced.
  const link = async (raw: string) => {
    if (!raw) return;
    // A bare "example.com" becomes a *relative* href — the link renders but
    // goes nowhere, which reads as "insert did nothing". Anything already
    // carrying a scheme, or an explicit site-root/anchor, is left alone.
    const url = /^([a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(raw) ? raw : `https://${raw}`;
    if (isSource()) {
      const ta = props.textareaRef();
      if (ta && ta.selectionEnd > ta.selectionStart) {
        applySpell("url", url);
        return;
      }
      // The scraped preview block is bbcode — only worth building where bbcode
      // is still expanded. Elsewhere a bare link is the honest answer.
      if (!bbTokens()) { insertSource(linkText(url, props.mimetype, fallback())); return; }
      setLinkLoading(true);
      const meta = await fetchLinkMeta(url);
      setLinkLoading(false);
      meta?.embed ? insertEmbed(url) : insertSource(linkMetaToBbcode(url, meta));
      return;
    }
    if (editorHasSelection()) { exec("createLink", url); return; }
    setLinkLoading(true);
    const meta = await fetchLinkMeta(url);
    setLinkLoading(false);
    if (meta?.embed && bbTokens()) { insertEmbed(url); return; }
    // exec() puts lastRange back, so the caret returns to where the user left
    // it even though focus moved to the panel and then away during the fetch.
    exec("insertHTML", linkMetaToHtml(url, meta));
  };

  // One button for image/video/audio: the URL's extension already says which
  // it is, so asking the user to pick first is a click they can't get wrong
  // but still have to make. A URL with no media extension may be a video
  // *page* (YouTube, PeerTube, …): the scrape says whether it advertises
  // oEmbed, and if so it becomes [embed]. Otherwise it falls back to an image
  // (what the plain [img] button always did) — an extensionless image URL
  // isn't HTML, so its scrape just fails.
  const media = async (u: string) => {
    if (!u) return;
    const ext = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(u)?.[1]?.toLowerCase() ?? "";
    if (/^(mp4|webm|ogv|mov|m4v)$/.test(ext)) {
      isSource()
        ? applySpell("video", u)
        : insertBlock(`<div><video src="${escapeHtml(u)}" controls preload="none" style="max-width:100%"></video></div>`);
      return;
    }
    if (/^(mp3|ogg|oga|wav|m4a|flac|opus|aac)$/.test(ext)) {
      isSource()
        ? applySpell("audio", u)
        : insertBlock(`<div><audio src="${escapeHtml(u)}" controls preload="none"></audio></div>`);
      return;
    }
    if (!/^(png|jpe?g|gif|webp|avif|svg|bmp)$/.test(ext)) {
      setLinkLoading(true);
      const meta = await fetchLinkMeta(u);
      setLinkLoading(false);
      if (meta?.embed) {
        // [embed] is bbcode-only; other formats get the ordinary link.
        bbTokens() ? insertEmbed(u) : void link(u);
        return;
      }
    }
    isSource() ? applySpell("img", u) : exec("insertImage", u);
  };

  // Plain text in both tabs, like [card=…] below: htmlToSource keeps it
  // verbatim, and the rendered post turns it into the player.
  const insertEmbed = (u: string) => {
    const token = `[embed]${u}[/embed]`;
    isSource() ? insertSource(token) : exec("insertText", token);
  };

  // The text/bbcode is built by LatexComposerModal (it knows inline vs.
  // block, and image vs. live mode); here we just splice it in, mirroring
  // how media() inserts raw bbcode for source and a real DOM
  // node for wysiwyg.
  // The compact [share=<id>]/[card=<id>] token is plain text in both tabs: in
  // wysiwyg the blur pass (RichEditor.onEditorBlur) swaps it for the rendered
  // chip, so inserting markup here would only fight that.
  const insertItem = (it: OwnItem, view: EmbedView) => {
    const token = it.type === "card" ? `[card=${it.iid}][/card]` : shareToken(embedKey(String(it.iid), view));
    if (isSource()) { insertSource(token); return; }
    insertBlock(it.type === "card" ? compactCardEmbed(String(it.iid)) : compactShareEmbed(embedKey(String(it.iid), view)));
    const el = props.editorRef();
    if (el) { hydrateShareEmbeds(el); hydrateCardEmbeds(el); }
  };

  // [zrl]: the link carries a remote reader's identity, so a restricted item
  // opens for those it was shared with.
  const insertItemLink = (it: OwnItem) => {
    const url = window.location.origin + it.url;
    if (isSource()) {
      const ta = props.textareaRef();
      if (ta && ta.selectionEnd > ta.selectionStart) { applySpell("url", url); return; }
      const s = sp("url", url);
      const bb = normalizeMime(props.mimetype) === "text/bbcode";
      const label = it.title.replace(/[[\]]/g, "");
      insertSource(bb ? `[zrl=${url}]${label}[/zrl]` : s && "open" in s ? s.open + label + s.close : url);
      return;
    }
    if (editorHasSelection()) { exec("createLink", url); return; }
    exec("insertHTML", `<a class="zrl" href="${escapeHtml(url)}">${escapeHtml(it.title)}</a>&nbsp;`);
  };

  // A link that PageView turns into the list (content-list/config.ts).
  const listTitle = useListTitle();
  const insertList = (c: ListConfig) => {
    const url = listHref(window.location.origin, currentNick() ?? "", c);
    const label = listTitle(c).replace(/[[\]]/g, "");
    if (!isSource()) { insertBlock(`<p><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></p>`); return; }
    const s = sp("url", url);
    insertSource(`\n${normalizeMime(props.mimetype) === "text/bbcode" ? `[url=${url}]${label}[/url]` : s && "open" in s ? s.open + label + s.close : url}\n`);
  };

  const insertPhotos = (photos: Photo[]) => {
    const alt = (p: Photo) => (p.title || p.filename).replace(/[[\]]/g, "");
    const md = normalizeMime(props.mimetype) !== "text/bbcode";
    const src = photos.map((p) => props.photoGrid
      ? (md ? `[img ${bbAlt(alt(p))}]${variantSrc(p.src, 2)}#grid[/img]` : `[zmg=${variantSrc(p.src, 2)}#grid]${alt(p)}[/zmg]`)
      : `[zrl=${p.link}][zmg=${variantSrc(p.src, 1)}]${alt(p)}[/zmg][/zrl]`).join("\n");
    if (isSource()) { insertSource(bbcodeToInsert(src, props.mimetype ?? "text/bbcode", fallback()) + "\n"); return; }
    const img = (p: Photo) => props.photoGrid
      ? `<img class="zrl" src="${escapeHtml(variantSrc(p.src, 2))}#grid" alt="${escapeHtml(alt(p))}">`
      : `<a class="zrl" href="${escapeHtml(p.link)}"><img class="zrl" src="${escapeHtml(variantSrc(p.src, 1))}" alt="${escapeHtml(alt(p))}"></a>`;
    exec("insertHTML", photos.map(img).join("<br>") + "<br>");
  };

  const insertLatex = (text: string) => {
    if (isSource()) {
      insertSource(text);
      return;
    }
    if (props.latexMode === "live") {
      // Plain $…$ / $$…$$ text — rendered later by hydrateLatex() wherever
      // this content is displayed, so wysiwyg just gets the literal text.
      exec("insertText", text.trim());
      return;
    }
    const trimmed = text.trim();
    const isBlock = trimmed.startsWith("[center]");
    const inner = isBlock ? trimmed.slice("[center]".length, -"[/center]".length) : trimmed;
    const m = /^\[img width='(\d+)' class='bb-latex-img' ([^\]]*)\](.+)\[\/img\]$/s.exec(inner);
    if (!m) return;
    const [, width, altAttr, src] = m;
    const alt = readAlt(altAttr);
    // Constrain to the un-scaled width so the retina (3x) raster displays at
    // its intended inline size — same convention as applyImgWidth() below.
    // class="bb-latex-img" (see index.css) overrides Tailwind preflight's
    // `img { display: block }` so it flows inline like the saved post will.
    const html = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" class="bb-latex-img" style="width:${width}px" />`;
    isBlock ? insertBlock(`<div style="text-align:center">${html}</div>`) : exec("insertHTML", html);
  };

  // Image mode (federated bodies): the uploaded PNG, then the source in a
  // collapsed [open] block so it can be copied back into the modal — plain
  // [code], not [code=mermaid], or an in-app reader would draw it twice.
  // Live mode: a mermaid code block for hydrateMermaid(), spelled for the
  // body's format. WYSIWYG gets bbcodeToHtml()'s own markup in both cases,
  // which is what htmlToSource() round-trips on blur.
  const insertDiagram = (d: DiagramInsert) => {
    const src = d.source.trim();
    const esc = src.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    if (d.img) {
      const alt = t("editor.diagram_alt", { kind: diagramKind(src) }).replace(/\s+/g, " ");
      const bb =
        `[img width='${d.img.width}' ${bbAlt(alt)}]${d.img.url}[/img]\n` +
        `[open=${t("editor.diagram_source_summary")}][code]${src}[/code][/open]`;
      isSource() ? insertSource(`\n${bb}\n`) : insertBlock(bbcodeToHtml(bb));
      return;
    }
    const block = `<pre><code class="language-mermaid">${esc}</code></pre>`;
    if (!isSource()) { insertBlock(block); return; }
    const mime = normalizeMime(props.mimetype);
    insertSource(
      mime === "text/markdown" ? `\n\`\`\`mermaid\n${src}\n\`\`\`\n`
      : mime === "text/html" ? block
      : `\n[code=mermaid]\n${src}\n[/code]\n`,
    );
  };

  // Either a flat [img] tag (drawing inserted as an image) or an
  // [attachment] tag (the .excalidraw scene inserted as a file). Only the
  // former has a live preview; the attachment goes in as literal bbcode.
  const insertExcalidraw = (bbcode: string) => {
    if (isSource()) {
      insertSource(bbcode);
      return;
    }
    const m = /^\[img ([^\]]*)\](.+)\[\/img\]$/.exec(bbcode);
    if (!m) {
      exec("insertText", bbcode);
      return;
    }
    const [, altAttr, src] = m;
    const alt = readAlt(altAttr);
    exec("insertHTML", `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />`);
  };

  // Literal [map=lat lon] bbcode — the WYSIWYG has no live map preview, same
  // as latexMode "live" leaves plain $…$ text for the renderer to pick up.
  const insertMap = (bbcode: string) => {
    isSource() ? insertSource(bbcode) : exec("insertText", bbcode);
  };

  const insertEmoji = (entry: EmojiEntry) => {
    isSource() ? insertSource(entry.shortname + " ") : exec("insertHTML", `${emojiEntryToImg(entry)} `);
  };

  // Clamped: the fields are free number inputs, and one stray extra digit
  // would otherwise build a few thousand cells.
  const table = (colsRaw: string, rowsRaw: string) => {
    const cols = Math.min(20, Math.max(1, parseInt(colsRaw, 10) || 2));
    const rows = Math.min(50, Math.max(0, parseInt(rowsRaw, 10) || 2));
    if (isSource()) { applySpell("table", `${cols}x${rows}`); return; }
    // Empty cells (a <br> keeps their height and takes the caret); the
    // table bar (TableTools.tsx) grows or trims it from there.
    const header   = "<tr>" + "<th><br></th>".repeat(cols) + "</tr>";
    const dataRows = ("<tr>" + "<td><br></td>".repeat(cols) + "</tr>").repeat(rows);
    edit((m, s) => {
      const t = fragment(`<table border="1">${header}${dataRows}</table>`);
      ops.insertBlock(s, m, t, t.querySelector("th"));
    });
  };

  const spoiler = (label: string) => {
    if (isSource()) {
      applySpell("spoiler", label);
    } else {
      // Open, or the text being hidden can't be typed into.
      edit((m, s) => {
        const d = document.createElement("details");
        d.open = true;
        const body = document.createElement("div");
        const summary = document.createElement("summary");
        summary.textContent = label || bbText().spoiler;
        d.append(summary, body);
        ops.wrapBlock(s, m, d, body, true);
      });
    }
  };

  // Attachment inserts — rendered immediately before the link button at every
  // level that has one, since adding a file is at least as common as a link.
  const AttachButtons = () => (
    <Show when={props.attach}>
      {(a) => (
        <>
          <Btn help="composing-posts.attachments" title={t("editor.attach_file_title")} onPress={() => a().openFile()}>
            <MdOutlineAttach_file class="w-4 h-4" />
          </Btn>
          <Show when={a().canBrowse}>
            <Btn help="composing-posts.attachments" title={t("editor.attach_browse_title")} onPress={() => a().openBrowse()}>
              <MdOutlineImage class="w-4 h-4" />
            </Btn>
          </Show>
          <Btn help="composing-posts.attachments" title={t("editor.cam_btn_title")} onPress={() => a().openCamera()}>
            <MdOutlinePhoto_camera class="w-4 h-4" />
          </Btn>
        </>
      )}
    </Show>
  );

  // Rendered in two places (before the utility spacer when open, closing the
  // basics row when not), so it lives here rather than being written twice.
  const ToolsToggle = () => (
    <>
      <Sep />
      <Btn
        title={toolsOpen() ? t("editor.fewer_tools") : t("editor.more_tools")}
        onPress={() => setToolsOpen(!toolsOpen())}
        active={toolsOpen()}
      >
        <MdOutlineChevron_right class={"w-4 h-4 transition-transform duration-200 " + (toolsOpen() ? "rotate-180" : "")} />
      </Btn>
    </>
  );

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  // Same functions as the buttons, so a key does exactly what its button does
  // in either tab. Each fires only where its button is offered.

  /** "Mod+Shift+X" spelled for this platform and locale ("Strg+Umschalt+X", "⌘⇧X"). */
  const keys = (combo: string) => {
    const mac: Record<string, string> = { Mod: "⌘", Shift: "⇧", Alt: "⌥" };
    const pc: Record<string, string> = { Mod: t("editor.key_ctrl"), Shift: t("editor.key_shift"), Alt: "Alt" };
    return combo.split("+").map((k) => (IS_MAC ? mac : pc)[k] ?? k).join(IS_MAC ? "" : "+");
  };
  const withKeys = (label: string, combo: string) => `${label} (${keys(combo)})`;

  let openLink: (() => void) | undefined;

  const shortcut = (e: KeyboardEvent): boolean => {
    // AltGr reaches us as Ctrl+Alt on Windows — AltGr+7 is "{" on a German
    // keyboard, not a heading.
    if (!(IS_MAC ? e.metaKey : e.ctrlKey) || e.getModifierState?.("AltGraph")) return false;
    const blocks = !isCompact() && !isSource() && can("b");
    const fire = (ok: boolean, fn: () => void) => (ok ? (fn(), true) : false);
    if (!e.shiftKey && !e.altKey) {
      switch (e.key.toLowerCase()) {
        case "b": return fire(can("b"), bold);
        case "i": return fire(can("i"), italic);
        case "u": return fire(can("u"), underline);
        case "e": return fire(isFull() && can("code"), code);
        case "k": return fire(!!openLink, () => openLink!());
        case "\\": return fire(isFull() && !isSource() && can("b"), clearFormatting);
        case ".": return fire(!isCompact() && can("sup"), supMark);
        case ",": return fire(!isCompact() && can("sub"), subMark);
      }
      return false;
    }
    // Physical keys from here: Shift+7 is "&" or "/" depending on layout.
    if (e.shiftKey && !e.altKey) {
      switch (e.code) {
        case "KeyX":   return fire(can("s"), strike);
        case "Digit7": return fire(blocks, () => list("number"));
        case "Digit8": return fire(blocks, () => list("bullet"));
        case "Digit9": return fire(!isCompact() && can("quote"), () => quote(""));
      }
      return false;
    }
    const lvl = e.altKey && !e.shiftKey ? /^Digit([0-3])$/.exec(e.code)?.[1] : undefined;
    return lvl !== undefined && fire(isFull() && can("h"), () => heading(lvl === "0" ? "p" : `h${lvl}`));
  };
  props.bindShortcuts?.(shortcut);

  // ── Slash menu (SlashMenu.tsx) ─────────────────────────────────────────────
  // "/" typed at a line start or after a space opens it; the text typed after
  // it filters. Picking deletes the "/query" and runs the item's toolbar
  // action. Settings → Features → Editor `spa_slash` switches it off.
  let openMedia: (() => void) | undefined;
  const [slash, setSlash] = createSignal<{ node: Text; start: number; query: string; rect: DOMRect } | null>(null);
  const [slashActive, setSlashActive] = createSignal(0);
  const closeSlash = () => setSlash(null);

  /** A panel that lives behind "More formatting": unfold it, then open. */
  const viaTools = (open: () => (() => void) | undefined) => () => {
    if (!toolsOpen()) setToolsOpen(true);
    queueMicrotask(() => open()?.());
  };

  const closeInsert = () => { setInsertOpen(null); };
  const InsertBtn = () => (
    <Btn help="composing-posts.inserting_your_own_content" title={t("editor.insert_title")} onPress={() => setInsertOpen("all")}>
      <MdOutlineLibrary_add class="w-4 h-4" />
    </Btn>
  );

  const slashItems = (): SlashItem[] => {
    const ic = (el: JSX.Element) => el;
    const h = (n: 1 | 2 | 3): SlashItem => ({
      id: `h${n}`, label: `${t("editor.heading")} ${n}`, aliases: `h${n} heading title`,
      icon: <span class="text-[0.625rem] font-semibold">H{n}</span>, run: () => heading(`h${n}`),
    });
    return [
      ...(isFull() && can("h") ? [h(1), h(2), h(3)] : []),
      ...(!isCompact() && can("b") ? [
        { id: "ul", label: t("editor.bullet_list"), aliases: "bullet list ul unordered", icon: ic(<MdOutlineFormat_list_bulleted class="w-4 h-4" />), run: () => list("bullet") },
        { id: "ol", label: t("editor.numbered_list"), aliases: "numbered list ol ordered", icon: ic(<MdOutlineFormat_list_numbered class="w-4 h-4" />), run: () => list("number") },
        { id: "alpha", label: t("editor.lettered_list"), aliases: "lettered list alpha abc", icon: <span class="text-[0.625rem] font-semibold">abc</span>, run: () => list("alpha") },
        { id: "check", label: t("editor.checklist"), aliases: "checklist todo task checkbox", icon: ic(<MdOutlineChecklist class="w-4 h-4" />), run: () => list("check") },
      ] : []),
      ...(!isCompact() && can("quote") ? [{ id: "quote", label: t("editor.blockquote"), aliases: "quote blockquote", icon: ic(<MdOutlineFormat_quote class="w-4 h-4" />), run: () => quote("") }] : []),
      ...(isFull() && can("code") ? [{ id: "code", label: t("editor.code_block"), aliases: "code pre", icon: ic(<MdOutlineCode class="w-4 h-4" />), run: code }] : []),
      ...(!isCompact() && can("hr") ? [{ id: "hr", label: t("editor.horizontal_rule"), aliases: "divider rule hr line separator", icon: ic(<MdOutlineHorizontal_rule class="w-4 h-4" />), run: hr }] : []),
      ...(isFull() && can("table") ? [{ id: "table", label: t("editor.table"), aliases: "table grid", icon: ic(<MdOutlineTable_chart class="w-4 h-4" />), run: () => table("3", "2") }] : []),
      ...(isFull() && can("spoiler") ? [{ id: "spoiler", label: t("editor.spoiler"), aliases: "spoiler details collapse hide", icon: ic(<MdOutlineVisibility_off class="w-4 h-4" />), run: () => spoiler("") }] : []),
      ...(!isCompact() && can("img") ? [{ id: "media", label: t("editor.media"), aliases: "image picture photo video audio media youtube embed", icon: ic(<MdOutlineImage class="w-4 h-4" />), run: viaTools(() => openMedia) }] : []),
      ...(openLink ? [{ id: "link", label: t("editor.link"), aliases: "link url", icon: ic(<MdOutlineLink class="w-4 h-4" />), run: () => openLink?.() }] : []),
      ...(props.attach ? [{ id: "file", label: t("editor.attach_file_title"), aliases: "attach file upload", icon: ic(<MdOutlineAttach_file class="w-4 h-4" />), run: () => props.attach!.openFile() }] : []),
      ...(!isCompact() && showLatex() ? [{ id: "latex", label: t("editor.latex_toolbar_title"), aliases: "latex math equation formula", icon: ic(<MdOutlineFunctions class="w-4 h-4" />), run: () => setLatexOpen(true) }] : []),
      ...(!isCompact() && showDiagram() ? [{ id: "diagram", label: t("editor.diagram_toolbar_title"), aliases: "diagram mermaid flowchart chart", icon: ic(<MdOutlineAccount_tree class="w-4 h-4" />), run: () => setDiagramOpen(true) }] : []),
      ...(!isCompact() && showExcalidraw() ? [{ id: "draw", label: t("editor.excalidraw_toolbar_title"), aliases: "drawing sketch excalidraw whiteboard", icon: ic(<MdOutlineBrush class="w-4 h-4" />), run: () => setExcalidrawOpen(true) }] : []),
      ...(!isCompact() && showMap() ? [{ id: "map", label: t("editor.map_toolbar_title"), aliases: "map location place", icon: ic(<MdOutlineMap class="w-4 h-4" />), run: () => setMapOpen(true) }] : []),
      ...(!isQuick() && showInsert() ? [
        { id: "insert", label: t("editor.insert_title"), aliases: "insert embed content link", icon: ic(<MdOutlineLibrary_add class="w-4 h-4" />), run: () => setInsertOpen("all") },
        ...[...insertKinds(installedApps()), ...(props.contentList ? ["list" as const] : [])].map((k) => ({
          id: k, label: t(`editor.insert_kind_${k}`), aliases: `${k} insert embed`,
          icon: ic(<MdOutlineLibrary_add class="w-4 h-4" />), run: () => { setInsertOpen(k); },
        })),
      ] : []),
    ];
  };
  const slashMatches = () => {
    const s = slash();
    return s ? filterSlash(slashItems(), s.query) : [];
  };

  const caretRect = (r: Range) => {
    const rects = r.getClientRects();
    return rects.length ? rects[rects.length - 1] : r.getBoundingClientRect();
  };

  const onDocInput = (e: Event) => {
    const surface = props.editorRef();
    if (!surface || !surface.contains(e.target as Node) || isSource()) return;
    const sel = window.getSelection();
    const r = sel?.rangeCount ? sel.getRangeAt(0) : null;
    const node = r?.startContainer;
    if (!r || !r.collapsed || node?.nodeType !== Node.TEXT_NODE) { closeSlash(); return; }
    const text = node as Text;
    const s = slash();
    if (!s) {
      const ie = e as InputEvent;
      if (ie.inputType !== "insertText" || ie.data !== "/" || !isFeatureEnabled("spa_slash")) return;
      if (document.querySelector("[data-suggest-popup]") || text.parentElement?.closest("pre, code, [contenteditable=false]")) return;
      if (!/(^|\s)\/$/.test(text.data.slice(0, r.startOffset).replace(/\u200B/g, ""))) return;
      setSlashActive(0);
      setSlash({ node: text, start: r.startOffset - 1, query: "", rect: caretRect(r) });
      return;
    }
    // Still typing the query in the same text node, right after the "/"?
    if (text !== s.node || r.startOffset <= s.start || text.data[s.start] !== "/") { closeSlash(); return; }
    const query = text.data.slice(s.start + 1, r.startOffset);
    if (/\s/.test(query) || !filterSlash(slashItems(), query).length) { closeSlash(); return; }
    setSlashActive(0);
    setSlash({ ...s, query, rect: caretRect(r) });
  };

  const pickSlash = (it: SlashItem) => {
    const s = slash();
    closeSlash();
    if (!s || !s.node.isConnected) return;
    // Delete "/query" through the editor (one input event, so the body and
    // undo follow), with the caret left where the item will insert.
    const r = document.createRange();
    r.setStart(s.node, s.start);
    r.setEnd(s.node, Math.min(s.node.data.length, s.start + 1 + s.query.length));
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
    document.execCommand("delete");
    lastRange = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : lastRange;
    it.run();
  };

  // Capture phase on the document: ahead of RichEditor's own Enter/Tab
  // handling, the composers' window listeners and Solid's delegated handlers.
  const onSlashKey = (e: KeyboardEvent) => {
    if (!slash()) return;
    const items = slashMatches();
    const step = (d: number) => setSlashActive((i) => (i + d + items.length) % items.length);
    if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else if (e.key === "Enter" || e.key === "Tab") { const it = items[slashActive()]; if (it) pickSlash(it); else closeSlash(); }
    else if (e.key === "Escape") closeSlash();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onSlashSelection = () => {
    const s = slash();
    if (!s) return;
    const sel = window.getSelection();
    const r = sel?.rangeCount ? sel.getRangeAt(0) : null;
    // Caret moved off the query (click elsewhere, arrow left past "/").
    if (!r || r.startContainer !== s.node || r.startOffset <= s.start || r.startOffset > s.start + 1 + s.query.length) closeSlash();
  };
  document.addEventListener("input", onDocInput, true);
  document.addEventListener("keydown", onSlashKey, true);
  document.addEventListener("selectionchange", onSlashSelection);
  onCleanup(() => {
    document.removeEventListener("input", onDocInput, true);
    document.removeEventListener("keydown", onSlashKey, true);
    document.removeEventListener("selectionchange", onSlashSelection);
  });

  const LinkPanel = () => (
    <Show when={can("url")}>
    <PromptPanel
      title={withKeys(t("editor.link"), "Mod+K")}
      opener={(fn) => { openLink = fn; }}
      icon={<MdOutlineLink class={["w-4 h-4", { "animate-pulse": linkLoading() }]} />}
      fields={[{ key: "url", label: t("editor.url_label") }]}
      submitLabel={t("editor.insert")}
      disabled={linkLoading()}
      onSubmit={(v) => { void link(v.url); }}
    />
    </Show>
  );

  // Left/Right/Home/End move between the bar's own buttons. Only from a
  // button: a panel's text field needs its arrow keys for the caret.
  const toolbarArrows = (e: KeyboardEvent) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    const cur = e.target as HTMLElement;
    if (!keys.includes(e.key) || cur.tagName !== "BUTTON") return;
    const bar = e.currentTarget as HTMLElement;
    const btns = [...bar.querySelectorAll<HTMLButtonElement>("button:not([disabled])")]
      .filter((b) => b.closest("[role=toolbar]") === bar && b.offsetParent !== null);
    const i = btns.indexOf(cur as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? btns.length - 1
      : (i + (e.key === "ArrowRight" ? 1 : -1) + btns.length) % btns.length;
    btns[next].focus();
  };

  return (
    <>
    <Show when={slash() && slashMatches().length ? slash() : null}>
      {(s) => (
        <SlashMenu
          rect={s().rect}
          items={slashMatches()}
          active={Math.min(slashActive(), slashMatches().length - 1)}
          onPick={pickSlash}
          onHover={setSlashActive}
        />
      )}
    </Show>
    <Show when={bubble()}>
      {(rect) => (
        <SelectionBubble
          rect={rect()}
          items={bubbleItems()}
          onLink={can("url") ? (u) => { void link(u); } : undefined}
        />
      )}
    </Show>
    <div
      role="toolbar"
      aria-label={t("editor.toolbar_label")}
      ref={helpable(() => "composing-posts.formatting_toolbar")}
      onKeyDown={toolbarArrows}
      // Tight where it's narrow: the basics fit a docked composer's one row.
      class="flex flex-wrap items-center gap-0 wide:gap-0.5 px-1 wide:px-2 py-2 shrink-0 border-t border-rim rounded-b-lg bg-surface"
    >

      {/* ── Group 1: Inline formatting — all levels ── */}
      {/* marks() only tracks the WYSIWYG caret, so the source tab shows none. */}
      {/* Each mark renders only where the current format can spell it —
           text/plain can spell none of them, so the group disappears. */}
      <Show when={can("b")}>
        <Btn title={withKeys(t("editor.bold"), "Mod+B")} onPress={bold} active={!isSource() && marks().bold}>
          <MdOutlineFormat_bold class="w-4 h-4" />
        </Btn>
      </Show>
      <Show when={can("i")}>
        <Btn title={withKeys(t("editor.italic"), "Mod+I")} onPress={italic} active={!isSource() && marks().italic}>
          <MdOutlineFormat_italic class="w-4 h-4" />
        </Btn>
      </Show>
      <Show when={can("u")}>
        <Btn title={withKeys(t("editor.underline"), "Mod+U")} onPress={underline} active={!isSource() && marks().underline}>
          <MdOutlineFormat_underlined class="w-4 h-4" />
        </Btn>
      </Show>
      <Show when={can("s")}>
        <Btn title={withKeys(t("editor.strikethrough"), "Mod+Shift+X")} onPress={strike} active={!isSource() && marks().strikeThrough}>
          <MdOutlineFormat_strikethrough class="w-4 h-4" />
        </Btn>
      </Show>
      <Show when={can("mark")}>
        <ColorPicker
          title={t("editor.highlight")}
          icon={<MdOutlineHighlight class="w-4 h-4" />}
          onPick={highlight}
          clearLabel={t("editor.highlight_none")}
          onClear={clearHighlight}
        />
      </Show>

      {/* Comments get the attachment inserts and nothing else — adding a file
           to a reply is common enough to earn a slot, the rest of the insert
           group is still one row too many here. Renders only when the composer
           passed `attach`, so a remote commenter (who cannot upload) sees
           nothing. */}
      <Show when={isComment() && props.attach}>
        <>
          <Sep />
          <AttachButtons />
        </>
      </Show>

      {/* ── Quick level stops here, plus the two inserts a short post still
           wants. Everything below is one row too many for a compact bar. ── */}
      <Show when={isQuick()}>
        <>
          <Sep />
          <AttachButtons />
          <LinkPanel />
          <EmojiPicker onSelect={insertEmoji} />
        </>
      </Show>

      {/* ── Groups 2–7: hidden for the compact levels ── */}
      <Show when={!isCompact()}>
        <>
          {/* ── Basics — always on, and they fit one row on a phone.
              Everything else folds behind the toggle below. ── */}
          <Sep />
          <AttachButtons />
          <LinkPanel />
          {/* Lists are WYSIWYG-only in every format (hence `disabled`), so in
              text/plain — which has no WYSIWYG tab and no list syntax — the
              button could never be anything but dead. */}
          <Show when={can("b")}>
          <ListToolDropdown
            disabled={isSource()}
            onSelect={list}
            hints={{ bullet: keys("Mod+Shift+8"), number: keys("Mod+Shift+7") }}
          />
          </Show>
          <EmojiPicker onSelect={insertEmoji} />

          <Show when={toolsOpen()}>
            <>
          {/* ── Group 2: Text appearance — nothing text/plain can say, so the
               divider goes with it. ── */}
          <Show when={can("color")}>
            <Sep />
          </Show>
          <Show when={can("color")}>
            <ColorPicker
              title={t("editor.text_color")}
              icon={<MdOutlineFormat_color_text class="w-4 h-4" />}
              onPick={color}
            />
          </Show>
          <Show when={can("font")}>
            <OptionMenu
              title={t("editor.font_family")}
              icon={<MdOutlineFont_download class="w-4 h-4" />}
              options={FONT_OPTIONS}
              onPick={font}
            />
          </Show>
          <Show when={can("size")}>
            <OptionMenu
              title={t("editor.font_size")}
              icon={<MdOutlineFormat_size class="w-4 h-4" />}
              options={SIZE_OPTIONS}
              onPick={size}
            />
          </Show>
          <Show when={can("sup")}>
            <Btn title={withKeys(t("editor.superscript"), "Mod+.")} onPress={supMark} active={!isSource() && marks().superscript}>
              <MdOutlineSuperscript class="w-4 h-4" />
            </Btn>
            <Btn title={withKeys(t("editor.subscript"), "Mod+,")} onPress={subMark} active={!isSource() && marks().subscript}>
              <MdOutlineSubscript class="w-4 h-4" />
            </Btn>
          </Show>

          {/* ── Group 3: Block elements ── */}
          <Sep />
          {/* Heading selector — full only. Works in source mode too: [h1]–[h6]
              are real bbcode (htmlToSource emits them, core renders them). */}
          <Show when={isFull() && can("h")}>
            <HeadingToolDropdown
              onSelect={heading}
              hints={{ p: keys("Mod+Alt+0"), h1: keys("Mod+Alt+1"), h2: keys("Mod+Alt+2"), h3: keys("Mod+Alt+3") }}
            />
          </Show>
          <Show when={can("quote")}>
          <PromptPanel
            title={withKeys(t("editor.blockquote"), "Mod+Shift+9")}
            icon={<MdOutlineFormat_quote class="w-4 h-4" />}
            fields={[{ key: "author", label: t("editor.quote_author") }]}
            submitLabel={t("editor.insert")}
            onSubmit={(v) => quote(v.author)}
            instead={unquote}
          />
          </Show>
          <Show when={isFull() && can("code")}>
            <>
              <Btn title={withKeys(t("editor.code_block"), "Mod+E")} onPress={code} active={!isSource() && marks().code}>
                <MdOutlineCode class="w-4 h-4" />
              </Btn>
            </>
          </Show>
          <Show when={can("hr")}>
            <Btn title={t("editor.horizontal_rule")} onPress={hr}>
              <MdOutlineHorizontal_rule class="w-4 h-4" />
            </Btn>
          </Show>
          <Show when={can("img")}>
          <PromptPanel
            title={t("editor.media")}
            icon={<MdOutlineImage class="w-4 h-4" />}
            fields={[{ key: "url", label: t("editor.media_url") }]}
            submitLabel={t("editor.insert")}
            onSubmit={(v) => media(v.url)}
            opener={(fn) => { openMedia = fn; }}
          />
          </Show>
          {/* The card/draw/map buttons insert raw bbcode tokens, so they only
              show where bbcode is still expanded; LaTeX and diagrams: see
              showLatex/showDiagram. */}
          <Show when={showLatex()}>
          <Btn help="composing-posts.math_and_latex" title={t("editor.latex_toolbar_title")} onPress={() => setLatexOpen(true)}>
            <MdOutlineFunctions class="w-4 h-4" />
          </Btn>
          </Show>
          <Show when={showDiagram()}>
          <Btn help="diagrams.the_diagram_button" title={t("editor.diagram_toolbar_title")} onPress={() => setDiagramOpen(true)}>
            <MdOutlineAccount_tree class="w-4 h-4" />
          </Btn>
          </Show>
          <Show when={showInsert()}><InsertBtn /></Show>
          <Show when={showExcalidraw()}>
            <Btn help="excalidraw.drawing_from_the_post_composer" title={t("editor.excalidraw_toolbar_title")} onPress={() => setExcalidrawOpen(true)}>
              <MdOutlineBrush class="w-4 h-4" />
            </Btn>
          </Show>
          <Show when={showMap()}>
            <Btn help="composing-posts.maps" title={t("editor.map_toolbar_title")} onPress={() => setMapOpen(true)}>
              <MdOutlineMap class="w-4 h-4" />
            </Btn>
          </Show>
          {/* ── Group 6: Rich structure — full only ── */}
          <Show when={isFull() && (can("table") || can("spoiler"))}>
            <>
              <Sep />
              <Show when={can("table")}>
              <PromptPanel
                title={t("editor.table")}
                icon={<MdOutlineTable_chart class="w-4 h-4" />}
                fields={[
                  { key: "cols", label: t("editor.table_columns"), value: "2", type: "number" },
                  { key: "rows", label: t("editor.table_rows"),    value: "2", type: "number" },
                ]}
                submitLabel={t("editor.insert")}
                onSubmit={(v) => table(v.cols, v.rows)}
              />
              </Show>
              <Show when={can("spoiler")}>
              <PromptPanel
                title={t("editor.spoiler")}
                icon={<MdOutlineVisibility_off class="w-4 h-4" />}
                fields={[{ key: "label", label: t("editor.spoiler_label") }]}
                submitLabel={t("editor.insert")}
                onSubmit={(v) => spoiler(v.label)}
              />
              </Show>
            </>
          </Show>

          {/* Open, the toggle sits here — ahead of the utility group's flex-1
              spacer, which would otherwise strand it alone at the far right. */}
          <ToolsToggle />

          {/* ── Group 7: Utility — full only, pushed right; disabled (not
              hidden) in source mode since it acts on the WYSIWYG DOM. ── */}
          <Show when={isFull() && can("b")}>
            <>
              <span class="flex-1" />
              <Show when={!isSource() && headings() >= 3}>
                <OutlineDropdown editorRef={props.editorRef} title={t("editor.outline")} />
              </Show>
              <Show when={props.onFind}>
                <Btn title={withKeys(t("editor.find_replace"), "Mod+F")} onPress={() => props.onFind?.()}>
                  <MdOutlineFind_replace class="w-4 h-4" />
                </Btn>
              </Show>
              <Show when={props.history}>
                {(h) => (
                  <>
                    <Btn title={withKeys(t("editor.undo"), "Mod+Z")} onPress={() => h().undo()} disabled={!h().canUndo()}>
                      <MdOutlineUndo class="w-4 h-4" />
                    </Btn>
                    <Btn title={withKeys(t("editor.redo"), "Mod+Shift+Z")} onPress={() => h().redo()} disabled={!h().canRedo()}>
                      <MdOutlineRedo class="w-4 h-4" />
                    </Btn>
                  </>
                )}
              </Show>
              <Btn
                title={withKeys(t("editor.clear_formatting"), "Mod+\\")}
                onPress={clearFormatting}
                disabled={isSource()}
              >
                <MdOutlineFormat_clear class="w-4 h-4" />
              </Btn>
            </>
          </Show>
            </>
          </Show>

          <Show when={!toolsOpen()}>
            <ToolsToggle />
          </Show>
        </>
      </Show>

      <Show when={isComment() && showInsert()}><InsertBtn /></Show>

      <Show when={props.trailing}>
        <span class="ml-auto flex items-center gap-0.5">{props.trailing}</span>
      </Show>
    </div>
    <Show when={latexOpen()}>
      <Loading>
        <LatexComposerModal
          mode={props.latexMode}
          onClose={() => setLatexOpen(false)}
          onInsert={afterModal(setLatexOpen, insertLatex)}
        />
      </Loading>
    </Show>

    <Show when={insertOpen()} keyed>
      {(k) => (
        <Loading>
          <InsertPickerModal
            kind={k === "all" ? undefined : k}
            canEmbed={canEmbed()}
            grid={!!props.photoGrid}
            onClose={() => setInsertOpen(null)}
            onLink={afterModal(closeInsert, insertItemLink)}
            onEmbed={(it, view) => afterModal(closeInsert, () => insertItem(it, view))(undefined)}
            onPhotos={afterModal(closeInsert, insertPhotos)}
            onList={props.contentList ? afterModal(closeInsert, insertList) : undefined}
          />
        </Loading>
      )}
    </Show>

    <Show when={mapOpen()}>
      <Loading>
        <MapPickerModal onClose={() => setMapOpen(false)} onInsert={afterModal(setMapOpen, insertMap)} />
      </Loading>
    </Show>

    <Show when={diagramOpen()}>
      <Loading>
        <DiagramComposerModal
          mode={props.latexMode}
          onClose={() => setDiagramOpen(false)}
          onInsert={afterModal(setDiagramOpen, insertDiagram)}
        />
      </Loading>
    </Show>

    <Show when={excalidrawOpen()}>
      {/* The Excalidraw chunk is heavy (React + the package); show the backdrop
          with a spinner while it downloads instead of nothing. */}
      <Loading
        fallback={
          <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/60">
            <Spinner size="2xl" class="text-white" />
          </div>
        }
      >
        <ExcalidrawComposerModal
          onClose={() => setExcalidrawOpen(false)}
          onInsert={afterModal(setExcalidrawOpen, insertExcalidraw)}
        />
      </Loading>
    </Show>
    </>
  );
}

function Sep() {
  return <span class="w-px h-4 bg-rim mx-0.5 self-center" />;
}

function Btn(props: {
  title: string;
  /** Help-mode target ("<doc>.<section>"); without one the toolbar's own applies. */
  help?: string;
  onPress: (e: MouseEvent) => void;
  children: any;
  disabled?: boolean;
  /** Caret is inside this mark — same lit style the dropdowns use when open. */
  active?: boolean;
}) {
  return (
    <IconButton
      label={props.title}
      ref={helpable(() => props.help)}
      size="sm"
      pressed={props.active}
      disabled={props.disabled}
      onMouseDown={(e) => {
        e.preventDefault();
        if (!props.disabled) props.onPress(e);
      }}
      // Keyboard Enter/Space fires only click (detail 0); mouse already acted.
      onClick={(e) => {
        if (e.detail === 0 && !props.disabled) props.onPress(e);
      }}
    >
      {props.children}
    </IconButton>
  );
}
