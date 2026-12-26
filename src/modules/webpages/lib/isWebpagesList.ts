import { useLocation } from "@solidjs/router";

const MANAGERS = ["menus", "layouts", "blocks"] as const;
export type WebpagesList = "pages" | (typeof MANAGERS)[number];

// The webpages module shares one moduleId across its four lists (pages,
// menus, layout templates, blocks), the editors (new/edit), and even rendered
// comanche pages at /page/:nick/*path — Layout.tsx's <Slot moduleId> only
// knows the module, not which route is active, so the module-default
// header/content widgets ask here. Null outside the lists.
export function useWebpagesList(): () => WebpagesList | null {
  const location = useLocation();
  return () => {
    const [module, , section, more] = location.pathname.split("/").filter(Boolean);
    if (module !== "webpages" || more) return null;
    return section ? (MANAGERS.find((m) => m === section) ?? null) : "pages";
  };
}
