// node --experimental-strip-types src/shared/editor/insert/embedTokens.test.ts
import assert from "node:assert/strict";
import { SHARE_TOKEN, embedKey, linkInstead, markOwn, sharePreviewUrl, shareToken } from "./embedTokens.ts";
for (const s of ["[share=12][/share]", "[share=12]summary[/share]"]) {
  const m = SHARE_TOKEN.exec(s)!;
  assert.equal(shareToken(embedKey(m[1], m[2])), s);
}
assert.equal(SHARE_TOKEN.exec("[share author='x']b[/share]"), null);
assert.equal(sharePreviewUrl("12/excerpt"), "/spa/item/12/sharepreview?as=excerpt");
const body = "a [share=1]summary[/share] [card=2][/card] [share=3][/share]";
assert.equal(markOwn(body, [1, 2]), "a [share=1]summary own[/share] [card=2]own[/card] [share=3][/share]");
assert.equal(linkInstead(body, [{ id: 1, title: "T [x]", url: "https://h/a" }]), "a [zrl=https://h/a]T x[/zrl] [card=2][/card] [share=3][/share]");
console.log("ok embedTokens");
