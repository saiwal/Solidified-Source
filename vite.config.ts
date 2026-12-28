import { defineConfig, type Plugin } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import solid from "@solidjs/vite-plugin";
import path from "path";
import { readdirSync, readFileSync, writeFileSync, statSync, rmSync, existsSync } from "fs";
import { THEME_SLUG, ASSET_WEB_PATH, BUILD_OUT_DIR_REL, OVERLAY_DIR_REL } from "./theme.config.mjs";
import { SPA_CORE_PLACEHOLDER } from "@utsukta/spa-core";
import { uiShadow, srcShadow } from "@utsukta/spa-ui/vite-plugin";

// Step 2 plumbing check: this repo (theme-solidified) resolving
// @utsukta/spa-core via the npm workspace. Remove once Step 3 gives this
// package a real consumer.
console.log(`[spa-core] workspace link ok: ${SPA_CORE_PLACEHOLDER}`);

/** Virtual module `virtual:public-listing/<folder>` → sorted filename array. */
function publicDirListing(): Plugin {
  const PREFIX = "virtual:public-listing/";
  const RESOLVED = "\0" + PREFIX;
  return {
    name: "public-dir-listing",
    resolveId(id) {
      if (id.startsWith(PREFIX)) return RESOLVED + id.slice(PREFIX.length);
    },
    load(id) {
      if (!id.startsWith(RESOLVED)) return;
      const folder = id.slice(RESOLVED.length);
      const dir = path.join(import.meta.dirname, "public", folder);
      const files = readdirSync(dir)
        .filter((f) => /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(f))
        .sort();
      return `export default ${JSON.stringify(files)}`;
    },
  };
}

const FFMPEG_CORE_DIR = path.resolve(import.meta.dirname, "node_modules/@ffmpeg/core/dist/umd");

const FFMPEG_WORKER_SRC = path.resolve(import.meta.dirname, "src/ffmpeg-worker.js");

/** Serve @ffmpeg/core WASM files + our custom worker during dev at the same path used in production. */
function serveFFmpegCore(): Plugin {
  const FFMPEG_BASE = ASSET_WEB_PATH + "/ffmpeg/";
  const CORE_FILES: Record<string, string> = {
    "ffmpeg-core.js":   "text/javascript",
    "ffmpeg-core.wasm": "application/wasm",
  };
  return {
    name: "serve-ffmpeg-core",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(FFMPEG_BASE)) return next();
        const file = req.url.slice(FFMPEG_BASE.length).split("?")[0];
        let filePath: string;
        let contentType: string;
        if (file === "ffmpeg-worker.js") {
          filePath = FFMPEG_WORKER_SRC;
          contentType = "text/javascript";
        } else if (CORE_FILES[file]) {
          filePath = path.join(FFMPEG_CORE_DIR, file);
          contentType = CORE_FILES[file];
        } else {
          return next();
        }
        const data = readFileSync(filePath);
        res.setHeader("Content-Type", contentType);
        res.setHeader("Cache-Control", "no-store");
        res.end(data);
      });
    },
  };
}
const OUT_DIR = path.resolve(import.meta.dirname, BUILD_OUT_DIR_REL);

// Theme name/version/description: solidified's come from the theme.php header
// comment (the one Hubzilla's theme list reads); an overlay theme's
// themes/<slug>/theme.json overrides any of them, in the footer (__THEME_*__)
// and in its deployed theme.php header (templateThemeSlug).
const phpHeader = (k: string) =>
  readFileSync("src/php/theme.php", "utf-8").match(new RegExp(`^[\\s*]*${k}:\\s*(.+)$`, "m"))?.[1].trim() ?? "";
const overlayMetaFile = OVERLAY_DIR_REL && path.resolve(import.meta.dirname, OVERLAY_DIR_REL, "../theme.json");
const THEME_META: { name: string; version: string; description: string } = {
  name: phpHeader("Name"),
  version: phpHeader("Version"),
  description: phpHeader("Description"),
  ...(overlayMetaFile && existsSync(overlayMetaFile) ? JSON.parse(readFileSync(overlayMetaFile, "utf-8")) : {}),
};

// Dev-server only: when the app is served by the hub itself these paths are
// already same-origin, so none of this applies to a built theme.
const hubProxy = { target: "https://hz-ddev.ddev.site", changeOrigin: true, secure: false };

/**
 * Post-processes the PHP files vite-plugin-static-copy just wrote (theme.php,
 * manifest.php, mod/spa.php, hooks/webpush.php) so the "solidified" literals
 * baked into function names / asset paths track THEME_SLUG instead. No-op
 * text substitution while THEME_SLUG stays "solidified" — becomes real
 * templating the day a second theme sets a different slug.
 *
 * Does NOT touch the deployed `spa-core/` folder — that's the shared
 * utsukta/spa-core package (namespace `Utsukta\SpaCore\...`), identical
 * across every theme, never slug-specific.
 */
/**
 * The optional live sidecar, bundled with its Yjs libraries into one file
 * beside the theme: `bun spa-live/server.js` (packages/spa-live).
 */
function bundleLiveSidecar(): Plugin {
  return {
    name: "bundle-live-sidecar",
    apply: "build",
    async closeBundle() {
      const { build } = await import("rolldown");
      const dir = path.resolve(OUT_DIR, "../spa-live");
      await build({
        input: path.resolve(import.meta.dirname, "packages/spa-live/server.ts"),
        platform: "node",
        external: [/^node:/, "bun"],
        output: { file: path.join(dir, "server.js"), format: "esm" },
      });
      // The unbundled copy earlier builds deployed.
      rmSync(path.join(dir, "server.ts"), { force: true });
    },
  };
}

function templateThemeSlug(): Plugin {
  const slugLower = THEME_SLUG.toLowerCase();
  const slugPascal = slugLower.charAt(0).toUpperCase() + slugLower.slice(1);
  const dirs = ["php", "mod", "hooks"];

  function walk(dir: string, out: string[]) {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (full.endsWith(".php")) out.push(full);
    }
  }

  return {
    name: "template-theme-slug",
    closeBundle() {
      // composer.json: its autoloader-suffix names the theme's autoloader class,
      // and two themes with the same one can't load in one request.
      const files: string[] = [path.join(OUT_DIR, "../composer.json")].filter((f) => existsSync(f));
      for (const d of dirs) {
        const full = path.join(OUT_DIR, "..", d);
        try {
          walk(full, files);
        } catch {
          // dir not copied (e.g. partial build) — skip
        }
      }
      for (const file of files) {
        const content = readFileSync(file, "utf-8");
        let replaced = content
          .replaceAll("solidified", slugLower)
          .replaceAll("Solidified", slugPascal);
        // An overlay's theme.json names and versions it in Hubzilla's list.
        if (OVERLAY_DIR_REL && file.endsWith(`${path.sep}php${path.sep}theme.php`)) {
          for (const [k, v] of [["Name", THEME_META.name], ["Version", THEME_META.version], ["Description", THEME_META.description]])
            replaced = replaced.replace(new RegExp(`^([\\s*]*${k}:\\s*).*$`, "m"), `$1${v}`);
        }
        if (replaced !== content) writeFileSync(file, replaced);
      }
    },
  };
}

/**
 * Empty the deployed docs/ before static-copy refills it. The copy only adds,
 * so a moved or deleted page lived on in the theme (and in the help sidebar).
 * Everything in it must come from src/docs.
 */
function cleanDeployedDocs(): Plugin {
  return {
    name: "clean-deployed-docs",
    apply: "build",
    buildStart() {
      rmSync(path.resolve(OUT_DIR, "../docs"), { recursive: true, force: true });
    },
  };
}

/**
 * Fail the build if the colour schemes didn't make it into the CSS. theme.css
 * is an @import, and CSS silently drops an @import placed after any other
 * statement — that once shipped a build where every preset scheme had no
 * colours (only "custom", injected at runtime, still worked).
 */
function assertThemeCss(): Plugin {
  return {
    name: "assert-theme-css",
    enforce: "post",
    // writeBundle, not generateBundle: Vite adds the CSS assets late, so an
    // earlier hook sees none and would fail every build.
    writeBundle(opts, bundle) {
      const css = Object.values(bundle)
        .filter((f) => f.type === "asset" && f.fileName.endsWith(".css"))
        .map((f) => String((f as { source: string | Uint8Array }).source))
        .join("");
      if (!/\[data-theme=["']?dark/.test(css) || !css.includes("--color-surface:")) {
        this.error(`theme.css is missing from the CSS bundle in ${opts.dir} — is an @import below another statement in index.css?`);
      }
    },
  };
}

export default defineConfig({
  plugins: [
    assertThemeCss(),
    cleanDeployedDocs(),
    uiShadow({ themeUiDir: path.resolve(import.meta.dirname, OVERLAY_DIR_REL ? `${OVERLAY_DIR_REL}/ui` : "src/ui") }),
    ...(OVERLAY_DIR_REL
      ? [srcShadow({ base: path.resolve(import.meta.dirname, "src"), overlay: path.resolve(import.meta.dirname, OVERLAY_DIR_REL) })]
      : []),
    publicDirListing(),
    serveFFmpegCore(),
    solid({ dev: process.env.SOLID_DEV === "1" || undefined }),
    viteStaticCopy({
      // v4 preserves the whole matched path under `dest`; stripBase drops the
      // leading source segments to keep the v3 deploy layout.
      targets: [
        { src: "src/docs", dest: "../", rename: { stripBase: 1 } },
        // An overlay theme's own img/ (its screenshot, for /admin/themes and the
        // new-channel theme picker) replaces solidified's rather than racing it.
        OVERLAY_DIR_REL && existsSync(path.resolve(import.meta.dirname, OVERLAY_DIR_REL, "../img"))
          ? { src: path.posix.join(OVERLAY_DIR_REL, "../img"), dest: "../", rename: { stripBase: 2 } }
          : { src: "src/img", dest: "../", rename: { stripBase: 1 } },
        { src: "src/mod", dest: "../", rename: { stripBase: 1 } },
        { src: "src/php", dest: "../", rename: { stripBase: 1 } },
        { src: "src/hooks", dest: "../", rename: { stripBase: 1 } },
        { src: "src/composer.json", dest: "../", rename: { stripBase: 1 } },
        // An overlay theme's own PHP (e.g. php/fixed_settings.php), next to src/php's.
        ...(OVERLAY_DIR_REL && existsSync(path.resolve(import.meta.dirname, OVERLAY_DIR_REL, "../php"))
          ? [{ src: path.posix.join(OVERLAY_DIR_REL, "../php"), dest: "../", rename: { stripBase: 2 } }]
          : []),
        // Shared Router/Handlers — deployed alongside this theme so its composer.json's
        // path repository (utsukta/spa-core) can resolve via a same-directory relative path.
        { src: "packages/spa-core/php", dest: "../spa-core", rename: { stripBase: 3 } },
        { src: `${FFMPEG_CORE_DIR}/ffmpeg-core.js`,   dest: "ffmpeg", rename: { stripBase: true } },
        { src: `${FFMPEG_CORE_DIR}/ffmpeg-core.wasm`, dest: "ffmpeg", rename: { stripBase: true } },
        { src: FFMPEG_WORKER_SRC,                     dest: "ffmpeg", rename: { stripBase: true } },
      ],
    }),
    templateThemeSlug(),
    bundleLiveSidecar(),
  ],
  define: {
    __THEME_SLUG__: JSON.stringify(THEME_SLUG),
    __THEME_NAME__: JSON.stringify(THEME_META.name),
    __THEME_VERSION__: JSON.stringify(THEME_META.version),
  },
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    // SOLID_DEV=1: Solid's dev runtime (diagnostics) in a readable bundle.
    ...(process.env.SOLID_DEV === "1" && { minify: false, sourcemap: true }),
    // Split: a lazy chunk's CSS (Excalidraw ~134 KB, KaTeX, Leaflet,
    // PhotoSwipe) loads with it — Vite's preload helper fetches it before the
    // import resolves, so no unstyled flash — instead of riding in the one
    // stylesheet every page downloads. Plyr/Shepherd stay global on purpose:
    // they're @imported in index.css, which overrides .plyr rules at equal
    // specificity and so must load after them. php/manifest.php reads the
    // entry's `css` list.
    cssCodeSplit: true,
    // .vite/manifest.json maps entry → hashed filenames; read by php/manifest.php
    manifest: true,
    // removed watch: {} — use vite build --watch from CLI
    rollupOptions: {
      // Excalidraw's Radix deps open with "use client" — a React Server
      // Components marker that means nothing in this client-only bundle, so
      // rolldown dropping it is correct. Silence only that code, once per file
      // it was dozens of lines burying real warnings.
      onwarn(warning, warn) {
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
      output: {
        entryFileNames: "app-[hash].js",
        chunkFileNames: "app-[name]-[hash].js",
        assetFileNames: (info) =>
          info.name?.endsWith(".css") ? "app-[name]-[hash].css" : "[name][extname]",
        manualChunks(id) {
          // React + Filerobot image editor land in a single vendor chunk so
          // the browser can cache them across deploys independently of app code.
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/react-filerobot-image-editor/") ||
            id.includes("node_modules/filerobot-image-editor/")
          ) {
            return "vendor-image-editor";
          }
          if (id.includes("node_modules/plyr/")) return "vendor-plyr";
          if (id.includes("node_modules/dompurify/")) return "vendor-dompurify";
        },
      },
    },
  },
  server: {
    // Every hub endpoint the app fetch()es directly (i.e. not through /spa).
    proxy: Object.fromEntries([
      ...[
        "/spa", "/perfstats", "/cloud", "/photo", "/attach", "/wall_upload",
        "/wall_attach", "/item", "/acl", "/follow", "/subthread",
        "/sse_bs", "/starred", "/smilies",
      ].map((path) => [path, hubProxy]),
      // These are SPA routes too (/hq, /notify, /notifications,
      // /cdav/calendar) — proxy the app's fetch()es but leave browser
      // navigations to the dev server so a reload still opens the SPA.
      ...["/hq", "/notify", "/notifications", "/cdav"].map((path) => [path, {
        ...hubProxy,
        bypass: (req: { url?: string; headers: Record<string, unknown> }) =>
          req.headers["sec-fetch-mode"] === "navigate" ? req.url : undefined,
      }]),
    ]),
  },
  base: ASSET_WEB_PATH + "/",
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
