// Terminal offers three palettes: matrix (green) and the two phosphor presets
// (amber, white). Any other scheme — a saved pref, a visited channel's, a
// switch from settings — is pinned back to matrix on <html>, the way
// stardate's scheme-lock pins LCARS. All three are dark, so .dark stays on.
// The observer writes only on a difference, so its own write doesn't loop.
export const PHOSPHORS = ["matrix", "phosphor-amber", "phosphor-white"] as const;

const root = document.documentElement;

function pin(): void {
  const cur = root.getAttribute("data-theme");
  if (!PHOSPHORS.includes(cur as (typeof PHOSPHORS)[number])) root.setAttribute("data-theme", "matrix");
  if (!root.classList.contains("dark")) root.classList.add("dark");
}

pin();
new MutationObserver(pin).observe(root, { attributes: true, attributeFilter: ["data-theme", "class"] });
