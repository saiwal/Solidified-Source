// How a note reads in the list: notes have no title field, so the first line
// of text is the title and what follows is the snippet.
import { renderBody } from "@utsukta/spa-core/lib/renderBody";

/** The note's text, one entry per visible line. Goes through renderBody so
 *  every format, [[wiki links]] and [crypt] read as they do on the page. */
export function notePreview(body: string, mimetype: string): { title: string; snippet: string } {
  const html = renderBody(body, mimetype).replace(/<\/?(?:br|hr|p|div|ul|ol|li|h[1-6]|table|tr|blockquote|pre|details)\b[^>]*>/gi, "\n$&\n");
  // An inert document: nothing in the body loads or runs.
  const doc = new DOMParser().parseFromString(html, "text/html");
  const lines = (doc.body.textContent ?? "").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const title = lines[0] || doc.querySelector("img")?.getAttribute("alt")?.trim() || "";
  return { title: title.slice(0, 200), snippet: lines.slice(1).join(" ").slice(0, 200) };
}
