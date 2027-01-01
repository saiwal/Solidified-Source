import { lazy, createMemo, onSettled, Loading, Show, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { useLocation, useNavigate } from "@solidjs/router";
import SubPageLayout from "@/shared/views/SubPageLayout";
import { CONNECTIONS_ITEMS } from "@/modules/connections";
import { DIRECTORY_ITEMS } from "../index";
import { Skeleton } from "@ui/Skeleton";
import { cardClass } from "@ui/Card";
import { ListRowSkeletons } from "@/shared/views/ui";
import { CardGridSkeleton } from "./Section";

const SECTIONS: Record<string, ReturnType<typeof lazy>> = {
  "connections":    lazy(() => import("./sections/ConnectionsSection")),
  "hubs":           lazy(() => import("./sections/HubsSection")),
  "people":         lazy(() => import("./sections/DirectorySection")),
  "suggest":        lazy(() => import("./sections/SuggestSection")),
  "privacy-groups": lazy(() => import("./sections/PrivacyGroupsView")),
  "contact-roles":  lazy(() => import("./sections/ContactRolesSection")),
  "guest-access":   lazy(() => import("./sections/GuestAccessSection")),
  "sources":        lazy(() => import("./sections/SourcesSection")),
  "invite":         lazy(() => import("./sections/InviteSection")),
};

const PrivacyGroupDetail = lazy(() => import("./sections/PrivacyGroupDetailView"));

/**
 * One shell for two modules: /connections/* (the people you know) and
 * /directory/* (finding new ones), each with its own nav entry and sidebar.
 */
export default function ConnectionsShellView() {
  const location = useLocation();
  const navigate = useNavigate();
  // One-time read: each module's routes mount their own shell, and the path
  // already names the next page while this one is leaving.
  const directory = untrack(() => location.pathname.startsWith("/directory"));

  // parts[0] = section slug, parts[1] = optional id
  // e.g. /connections/privacy-groups/26  →  ["privacy-groups", "26"]
  //      /directory/hubs                 →  ["hubs"]
  //      /tokens                         →  ["guest-access"] (classic path)
  //      /connections, /directory        →  []
  const pathParts = createMemo<string[]>(() => {
    const [root, ...rest] = location.pathname.split("/").filter(Boolean);
    return root === "tokens" ? ["guest-access"] : rest;
  });

  // Anything else under /connections (classic's /connections/pending) is the
  // list, whose item path is "".
  const items = directory ? DIRECTORY_ITEMS : CONNECTIONS_ITEMS;
  const activeKey = createMemo<string>(() => {
    const seg = pathParts()[0] ?? "";
    return items.some((i) => i.path === seg) ? seg : directory ? "people" : "";
  });
  const section = () => activeKey() || "connections";

  // Id is whatever sits after the section slug in the URL — no useParams needed.
  const groupId = createMemo<string | null>(() => {
    if (activeKey() !== "privacy-groups") return null;
    return pathParts()[1] ?? null;
  });

  // Router navigations run in a transition, which keeps the *previous*
  // section on screen (often mid-skeleton) until the next one's chunk lands —
  // so on a cold chunk you'd see the old section's skeleton, then the new
  // one's. Warming every chunk once the shell is up removes that wait.
  onSettled(() => {
    const warm = () => [...Object.values(SECTIONS), PrivacyGroupDetail].forEach((c) => c.preload());
    if ("requestIdleCallback" in window) requestIdleCallback(warm);
    else setTimeout(warm, 1);
  });

  return (
    <SubPageLayout base={directory ? "/directory" : "/connections"} items={items} activeKey={activeKey()} help={(p) => `connections.${p || "connections"}`}>
      <Loading fallback={<SectionSkeleton grid={["people", "suggest", "hubs"].includes(section())} />}>
        <Show
          when={groupId() !== null}
          fallback={<Dynamic component={SECTIONS[section()]} />}
        >
          <PrivacyGroupDetail
            id={groupId()!}
            onDeleted={() => navigate("/connections/privacy-groups", { replace: true })}
          />
        </Show>
      </Loading>
    </SubPageLayout>
  );
}

// The section's chunk on its way: the frame every section shares (Section.tsx).
function SectionSkeleton(props: { grid: boolean }) {
  return (
    <div class="max-w-5xl mx-auto px-4 md:px-6 py-6 space-y-4">
      <Skeleton class="hidden md:block h-7 w-48" />
      <Show when={props.grid} fallback={<div class={`${cardClass()} p-2`}><ListRowSkeletons count={5} class="-mx-3" /></div>}>
        <CardGridSkeleton count={6} />
      </Show>
    </div>
  );
}
