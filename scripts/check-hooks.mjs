#!/usr/bin/env node
// A theme's stylesheet hangs on names the app's markup carries: hz-* classes,
// data-widget and data-module values. Rename one and the theme loses that rule
// without a word, so this fails when a theme styles a name nothing emits.
//   node scripts/check-hooks.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const walk = (dir) => !existsSync(dir) ? [] :
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
const read = (dirs) => dirs.flatMap(walk).filter((f) => /\.(tsx?|php|mjs)$/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
const base = read(["src", "packages/spa-core/src", "packages/spa-core/php/Api", "packages/spa-ui/src"]);

let bad = 0;
for (const theme of readdirSync("themes")) {
  const file = `themes/${theme}/src/index.css`;
  if (!existsSync(file)) continue;
  const code = base + read([`themes/${theme}/src`]);
  const emitted = new Set(code.match(/\bhz-[a-z0-9-]*[a-z0-9]/g));
  // `hz-ws-${look}` and the like: any name with that start may exist.
  const starts = [...new Set([...code.matchAll(/\bhz-[a-z0-9-]*-(?=\$\{)/g)].map((m) => m[0]))];
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const miss = (at, what) => { bad++; console.log(`${file}:${css.slice(0, at).split("\n").length}  ${what}`); };
  const own = new Set([...css.matchAll(/@(?:keyframes|container)\s+([\w-]+)/g)].map((m) => m[1]));
  for (const m of css.matchAll(/\.(hz-[a-z0-9-]*[a-z0-9])/g))
    if (!emitted.has(m[1]) && !own.has(m[1]) && !starts.some((s) => m[1].startsWith(s))) miss(m.index, "." + m[1]);
  for (const m of css.matchAll(/\[data-(?:widget|module)[\^*$]?=["']([^"']+)["']\]/g))
    if (!code.includes(`"${m[1]}`) && !code.includes(`"${m[1].replace(/^\./, "")}`)) miss(m.index, m[0]);
}
console.log(bad ? `${bad} rules hang on names nothing emits` : "hooks ok");
process.exit(bad ? 1 : 0);
