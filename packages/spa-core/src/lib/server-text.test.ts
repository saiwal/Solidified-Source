// node --experimental-strip-types packages/spa-core/src/lib/server-text.test.ts
import assert from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { API_TEXTS, TEXTS, serverText } from "./server-text.ts";

assert.equal(serverText("Permission denied", "de"), "Keine Berechtigung");
assert.equal(serverText("Authentication required.", "de"), "Bitte melde dich an"); // core and the API differ in the full stop
assert.equal(serverText("name is required", "hi"), "नाम आवश्यक है");               // and in the case
assert.equal(serverText("Permission denied", "en"), "Permission denied");
assert.equal(serverText("Permission denied", "de-de"), "Keine Berechtigung");
assert.equal(serverText("hash required", "de"), "hash required");                    // unknown: as sent
// The varying parts land where the sentence wants them, the longer pattern wins.
assert.equal(serverText("Cannot delete 'gold': 3 account(s) are still assigned to it. Reassign them first.", "de"),
  "„gold“ kann nicht gelöscht werden: Noch zugewiesene Konten: 3. Weise sie erst neu zu.");
assert.equal(serverText("PayPal not configured for this seller", "de"), "PayPal ist bei diesem Verkäufer nicht eingerichtet");
assert.equal(serverText("Guest Access app is not installed", "de"), "Die App „Guest Access“ ist nicht installiert");
assert.equal(serverText("Upload error: 100% full", "de"), "Fehler beim Hochladen: 100% full");

// Every entry keeps its varying parts, and none is the text fetch.ts retries on.
for (const [k, [de, hi]] of Object.entries(TEXTS)) {
  const n = k.split("%").length;
  assert.ok(de.split("%").length === n && hi.split("%").length === n, `parts differ: ${k}`);
}
assert.ok(!("Invalid CSRF token" in TEXTS));

// The API still says what the keys say (a reworded message would silently go back to English).
const api = new URL("../../php/Api/", import.meta.url);
const php = (readdirSync(api, { recursive: true }) as string[])
  .filter((f) => f.endsWith(".php") && !f.endsWith(".test.php"))
  .map((f) => readFileSync(new URL(f, api), "utf8")).join("\n").replace(/'\s*\.\s*'/g, "").replace(/\\(['"])/g, "$1").toLowerCase();
const gone = Object.keys(API_TEXTS).filter((k) => !k.split("%").every((part) => part.trim().length < 4 || php.includes(part.trim().toLowerCase())));
assert.deepEqual(gone, [], "not in packages/spa-core/php any more");

console.log(`server-text: ${Object.keys(TEXTS).length} ok`);
