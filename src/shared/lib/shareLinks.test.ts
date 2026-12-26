// node --experimental-strip-types src/shared/lib/shareLinks.test.ts
import assert from "node:assert";
import { registerHooks } from "node:module";

(globalThis as any).window = { location: { origin: "https://hub.example" } };

// Vite's "@/" alias and extensionless specifiers, as in files/pathHelpers.test.ts.
registerHooks({
  resolve(spec, ctx, next) {
    // The dictionaries are a .tsx module only Vite can load.
    if (/(^|\/)i18n$/.test(spec)) return { url: "data:text/javascript,export const translate = (k) => k", shortCircuit: true };
    if (spec.startsWith("@/")) return next(new URL(`../../${spec.slice(2)}.ts`, import.meta.url).href, ctx);
    return spec.startsWith(".") && !/\.[a-z]+$/i.test(spec) ? next(`${spec}.ts`, ctx) : next(spec, ctx);
  },
});
const { buildShareBody, shareTargetForPost, shareTargetForPhoto, shareTargetForFile, shareTargetForCard } = await import("./shareLinks.ts");

// Public items use the compact [share=] token the server expands.
assert.equal(
  buildShareBody({ url: "https://hub.example/display/abc", title: "Hi", iid: 42 }),
  "\n[share=42][/share]\n",
);

// Private items can't be embedded — [share] refuses them — so they fall back
// to link + quote.
assert.equal(
  buildShareBody({ url: "https://hub.example/display/abc", title: "Hi", quote: "Body", iid: 42, itemPrivate: true }),
  "[url=https://hub.example/display/abc]Hi[/url]\n\n[quote]Body[/quote]",
);

// No iid at all (articles/cards without a local item) behaves the same way.
assert.equal(
  buildShareBody({ url: "https://hub.example/p/1" }),
  "[url=https://hub.example/p/1]https://hub.example/p/1[/url]",
);

// A private post exposes no embed row and never emits [share=].
const priv = shareTargetForPost({
  uuid: "u1", iid: 7, permalink: "", title: "T", body: "<p>hello</p>",
  authorName: "A", flags: ["private"],
} as any);
assert.equal(priv.url, "https://hub.example/display/u1");
assert.equal(priv.embed, undefined);
assert(!priv.postBody!.includes("[share="));

// permalink wins over the local route when present (it may be a remote hub).
const pub = shareTargetForPost({
  uuid: "u2", iid: 8, permalink: "https://other.example/item/9", title: "",
  body: "", authorName: "A", flags: [],
} as any);
assert.equal(pub.url, "https://other.example/item/9");
assert.equal(pub.embed?.[0].code, "[share=8][/share]");

// Photos embed the medium (-2) variant rather than whatever size was listed.
const photo = shareTargetForPhoto("bob", {
  resource_id: "r1", title: "Sunset", description: "on the pier",
  src: "https://hub.example/photo/r1-3.jpg",
} as any);
assert.equal(photo.url, "https://hub.example/photos/bob/image/r1");
assert(photo.postBody!.startsWith("[img]https://hub.example/photo/r1-2.jpg[/img]"));
assert.equal(photo.embed?.[0].code, "[zmg]https://hub.example/photo/r1-2.jpg[/zmg]");
assert.equal(photo.restricted, false);

// A photo the audience can't fetch (own ACL, or a private album folder) is
// flagged so the share sheet can warn before it posts a broken image.
const locked = shareTargetForPhoto("bob", {
  resource_id: "r2", title: "", description: "",
  src: "https://hub.example/photo/r2-2.jpg", is_private: true,
} as any);
assert.equal(locked.restricted, true);

// A public card posts as its own [card=] embed, not a link + quote.
const card = shareTargetForCard("bob", { uuid: "c1", iid: 5, title: "Card", body: "text", flags: [] } as any);
assert.equal(card.postBody, "\n[card=5][/card]\n");

// A private card falls back to link + quote (the server won't embed it for a non-owner).
const privCard = shareTargetForCard("bob", { uuid: "c2", iid: 6, title: "Card", body: "text", flags: ["private"] } as any);
assert(!privCard.postBody!.includes("[card="));

// A photo or file can also be sent as a copy (Matrix): the original, not a preview; never a folder.
const cat = shareTargetForPhoto("bob", { resource_id: "abc", src: "https://h/photo/abc-2.jpg", filename: "cat.jpg" } as any);
assert.deepEqual(cat.file, { url: "https://h/photo/abc-0.jpg", name: "cat.jpg" });
const pdf = { id: 1, filename: "a b.pdf", display_path: "Docs/a b.pdf", filetype: "application/pdf", filesize: 9, is_dir: false };
assert.deepEqual(shareTargetForFile("bob", pdf as any).file, { url: "/cloud/bob/Docs/a%20b.pdf", name: "a b.pdf", type: "application/pdf", size: 9 });
assert.equal(shareTargetForFile("bob", { ...pdf, is_dir: true } as any).file, undefined);

console.log("shareLinks: ok");
