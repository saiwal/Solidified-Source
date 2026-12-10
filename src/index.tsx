import { render } from "@solidjs/web";
import "./index.css";
import App from "./App";
import { loadTypography } from "@utsukta/spa-core/lib/typography";
import { loadBackground } from "@utsukta/spa-core/lib/background";
import { loadCornerRadius } from "@utsukta/spa-core/lib/corner-radius";
import { loadGlass } from "@utsukta/spa-core/lib/glass";
import { applyTheme } from "@utsukta/spa-core/lib/useTheme";
import { installOfflineFallback } from "@utsukta/spa-core/lib/offline-fallback";
import { i18nReady } from "@utsukta/spa-core/i18n";
import type { ThemeId } from "@utsukta/spa-core/types/theme.types";

// Before anything can issue a request.
installOfflineFallback();

// A deploy deletes the previous build's chunks (emptyOutDir) and the new
// service worker takes over at once (skipWaiting), so a tab still running the
// old build 404s on its next lazy import. Reload onto the new build — once per
// 30s, so a chunk that is genuinely missing can't loop. Offline the chunk just
// isn't cached; reloading wouldn't fetch it, so leave the error to the view.
window.addEventListener("vite:preloadError", (e) => {
  if (!navigator.onLine) return;
  const last = Number(sessionStorage.getItem("hz-chunk-reload") || 0);
  if (Date.now() - last < 30_000) return;
  sessionStorage.setItem("hz-chunk-reload", String(Date.now()));
  e.preventDefault();
  location.reload();
});

// Core rewrites /@nick and /~nick to channel/nick server-side (boot.php
// App::init), but only internally — the browser URL keeps the short form, which
// no route matches. Mirror the rewrite here, before the router reads
// window.location, so usePageNick() and moduleIdForPath() — both of which parse
// the pathname — see the one canonical shape.
const handle = location.pathname.match(/^\/[@~]([^/]+)(\/.*)?$/);
if (handle) {
  history.replaceState(
    null,
    "",
    `/channel/${handle[1]}${handle[2] ?? ""}${location.search}${location.hash}`,
  );
}

// Core answers a wall post's permalink (/item/<uuid>) with a redirect to
// /channel/<nick>?mid=<uuid>. Go straight to the post, before the router reads
// the URL — otherwise the whole channel page boots only to redirect again.
const wallMid = /^\/channel\/[^/]+\/?$/.test(location.pathname)
  && new URLSearchParams(location.search).get("mid");
if (wallMid) {
  history.replaceState(null, "", `/display/${encodeURIComponent(wallMid)}`);
}


// applyTheme, not a bare data-theme attribute: "custom" has no stylesheet rule
// of its own, so it needs its <style> injected here or the page paints with the
// light defaults until the settings fetch lands.
applyTheme((localStorage.getItem("hz-theme") as ThemeId) ?? "light");

loadTypography();
loadBackground();
loadCornerRadius();
loadGlass();

// Core strings load as their own chunks; render once they're in rather than
// paint raw keys. A failed load only warns, so this always resolves.
i18nReady().then(() => render(() => <App />, document.getElementById("root")!));
