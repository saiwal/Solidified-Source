// Checks packages/spa-core/src/keymap.json, the keyboard map the web binds
// and the TUI generates its defaults from: notation per platform, no browser
// keys on the web, no Ctrl chords a terminal mangles, no clashes beyond the
// declared precedence (lib/keymap-rules.ts — the same rules Settings →
// Keyboard applies to a user's keys), every web hint an en locale key, and
// every action labelled (settings.key_<action>) and every web scope too
// (settings.keys_scope_<scope>). `npm run check:keymap`.
import { readFileSync } from "node:fs";
import { mapErrors, onPlatform } from "../packages/spa-core/src/lib/keymap-rules.ts";

const root = new URL("../packages/spa-core/src/", import.meta.url);
const { version, scopes, bindings } = JSON.parse(readFileSync(new URL("keymap.json", root), "utf8"));
const errors = version === 2 ? mapErrors(bindings, scopes) : [`keymap.json version ${version}, expected 2`];

const src = {};
const enKey = (ns, key) => {
  src[ns] ??= (() => { try { return readFileSync(new URL(`i18n/locales/en/${ns}.ts`, root), "utf8"); } catch { return ""; } })();
  return new RegExp(`^\\s*${key}\\s*:`, "m").test(src[ns]);
};
const label = (action) => `key_${action.replace(/\./g, "_")}`;

for (const b of bindings) {
  for (const f of ["action", "key", "scope"]) if (typeof b[f] !== "string" || !b[f]) errors.push(`${JSON.stringify(b)}: missing ${f}`);
  if (onPlatform(b, "web")) {
    if (!b.hint) errors.push(`${b.action}: web binding without a hint`);
    else if (!enKey(...b.hint.split("."))) errors.push(`${b.action}: hint ${b.hint} not in the en locale`);
  }
}
for (const action of new Set(bindings.map((b) => b.action))) {
  if (!enKey("settings", label(action))) errors.push(`${action}: settings.${label(action)} not in the en locale`);
}
for (const scope of new Set(bindings.filter((b) => onPlatform(b, "web")).map((b) => b.scope))) {
  if (!enKey("settings", `keys_scope_${scope}`)) errors.push(`scope ${scope}: settings.keys_scope_${scope} not in the en locale`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
const web = bindings.filter((b) => onPlatform(b, "web")).length;
console.log(`keymap ok: ${bindings.length} bindings (${web} on the web), ${Object.keys(scopes).length} scopes`);
