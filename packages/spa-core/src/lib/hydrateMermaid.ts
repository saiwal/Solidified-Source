/**
 * hydrateMermaid.ts
 * Renders ```mermaid fenced blocks (markdown) and [code=mermaid] (bbcode) in
 * already-rendered HTML into diagrams, in place. Both formats emit the same
 * <pre><code class="language-mermaid">, so one selector covers them, and a
 * reader on another hub just sees the source as a code block.
 *
 * Same shape as hydrateLatex.ts: mermaid is only imported the first time a
 * page actually contains a diagram. Its chunks are already excluded from the
 * SW precache (build-sw.mjs globIgnores) since Excalidraw pulls them in too.
 */

let mermaidPromise: Promise<typeof import("mermaid").default> | null = null;

// Exported for the composer's diagram modal (renderMermaidImage.ts), so it
// shares this one import and its initialize() config.
export function loadMermaid() {
  mermaidPromise ??= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      // Bodies arrive from federated peers: "strict" keeps mermaid's own
      // sanitiser on and disables click callbacks / raw HTML labels.
      securityLevel: "strict",
      // The page's colours come per diagram (pageTheme), so the composer's
      // light-on-white export starts from a clean config.
    });
    return mermaid;
  });
  return mermaidPromise;
}

/** A CSS colour as #rrggbb: mermaid's own colour maths can't read color-mix()
 *  or oklch(), so the browser resolves it and one canvas pixel shows it. */
function hex(css: string): string {
  const probe = document.body.appendChild(document.createElement("i"));
  probe.style.color = css;
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  ctx.fillRect(0, 0, 1, 1);
  return "#" + [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, "0")).join("");
}

/** The reader's colour scheme and typeface, as mermaid's per-diagram directive. */
// ponytail: read when drawn; diagrams already on screen keep their colours
// through a scheme switch. Re-render on change if that matters.
function pageTheme(at: Element): string {
  const c = (name: string) => hex(`var(--color-${name})`);
  const tint = (name: string) => hex(`color-mix(in srgb, var(--color-${name}) 40%, var(--color-surface))`);
  const [txt, line, raised] = [c("txt"), c("muted"), c("elevated")];
  const slices = ["accent", "success", "warning", "danger", "muted"].map(tint);
  const themeVariables: Record<string, string | boolean> = {
    darkMode: document.documentElement.classList.contains("dark"),
    background: c("surface"),
    primaryColor: raised, primaryTextColor: txt, primaryBorderColor: line,
    secondaryColor: slices[0], tertiaryColor: c("base"),
    lineColor: line, textColor: txt, edgeLabelBackground: raised,
    noteBkgColor: slices[2], noteTextColor: txt, noteBorderColor: line,
    pieOpacity: "1", pieStrokeColor: line, pieOuterStrokeColor: line,
    pieSectionTextColor: txt, pieTitleTextColor: txt, pieLegendTextColor: txt,
  };
  slices.forEach((s, i) => { themeVariables[`pie${i + 1}`] = themeVariables[`cScale${i}`] = s; });
  // Quotes would end mermaid's directive string early.
  const fontFamily = getComputedStyle(at).fontFamily.replace(/["']/g, "");
  return `%%{init: ${JSON.stringify({ theme: "base", fontFamily, themeVariables: { ...themeVariables, fontFamily } })}}%%\n`;
}

/** Replaces every mermaid code block under `root` with a rendered diagram. */
export function hydrateMermaid(root: HTMLElement): void {
  // Wiki markdown is rendered server-side by MarkdownExtra, whose
  // code_class_prefix is "" — it emits class="mermaid", not language-mermaid.
  const blocks = root.querySelectorAll<HTMLElement>("pre > code.language-mermaid, pre > code.mermaid");
  if (!blocks.length) return;

  void loadMermaid().then((mermaid) => {
    const nodes: HTMLElement[] = [];
    const theme = pageTheme(root);
    for (const code of blocks) {
      const pre = code.parentElement;
      // Re-rendered (or already hydrated) while mermaid was loading.
      if (!pre?.isConnected) continue;
      const div = document.createElement("div");
      div.className = "mermaid";
      // bbcode.ts turns indentation into &nbsp; even inside [code]; mermaid's
      // lexer wants real spaces.
      // The directive goes after a "---" front matter block, which must come first.
      div.textContent = (code.textContent ?? "").replace(/ /g, " ")
        .replace(/^(\s*---\r?\n[\s\S]*?\n---\s*\n)?/, (front) => front.trimStart() + theme);
      pre.replaceWith(div);
      nodes.push(div);
    }
    // A syntax error leaves mermaid's error graphic in that block only.
    if (nodes.length) void mermaid.run({ nodes, suppressErrors: true });
  });
}
