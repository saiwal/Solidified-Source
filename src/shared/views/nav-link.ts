import { useNavigate } from "@solidjs/router";
import { opensElsewhere } from "@utsukta/spa-core/lib/useNav";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";

/**
 * What an `<a>` for a nav item needs besides its href: `target`, `rel`, and an
 * `open` for its click. Nothing for a page of a module. A link somebody added
 * opens in a new tab when it leads out of the app; one with a query
 * (/network?search=…) we open ourselves, since the router would mark it as the
 * current page on every page with that path.
 */
export function useNavLink() {
  const navigate = useNavigate();
  return (item: Pick<NavItemDef, "href" | "link">): { target?: string; rel?: string; open?: (e: MouseEvent) => void } => {
    const href = typeof item.href === "function" ? item.href() : item.href;
    // rel=external: the router leaves the link alone.
    if (!item.link) return /^https?:\/\//.test(href) ? { rel: "external" } : {};
    if (opensElsewhere(item)) return { target: "_blank", rel: "noopener noreferrer" };
    if (!/[?#]/.test(href)) return {};
    return {
      rel: "external",
      open: (e) => {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(href);
      },
    };
  };
}
