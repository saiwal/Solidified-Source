import { lazy, createMemo, onSettled, Loading, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { useLocation, useNavigate } from "@solidjs/router";
import SubPageLayout from "@/shared/views/SubPageLayout";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { CONNECTIONS_ITEMS } from "../index";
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

// Classic Hubzilla's own paths, served here as sections (registered in index.ts).
const CLASSIC_PATHS: Record<string, string> = { connections: "connections", tokens: "guest-access" };

const DEFAULT_BY_ROLE: Partial<Record<string, string>> = {
  owner:     "connections",
  local:     "people",
  remote:    "people",
  anonymous: "people",
};

export default function ConnectionsShellView() {
  const location = useLocation();
  const navigate = useNavigate();
  const role = useViewerRole();

  // parts[0] = section slug, parts[1] = optional id
  // e.g. /directory/privacy-groups/26  →  ["privacy-groups", "26"]
  //      /connections, /tokens         →  ["connections"], ["guest-access"] (classic paths)
  //      /directory/privacy-groups     →  ["privacy-groups"]
  //      /directory                    →  []
  const pathParts = createMemo<string[]>(() => {
    const parts = location.pathname.replace(/^\/directory\/?|^\//, "").split("/").filter(Boolean);
    if (parts[0] in CLASSIC_PATHS) parts[0] = CLASSIC_PATHS[parts[0]];
    return parts;
  });

  const activeKey = createMemo<string>(() => {
    const seg = pathParts()[0] ?? "";
    if (seg && seg in SECTIONS) return seg;
    return DEFAULT_BY_ROLE[role()] ?? "people";
  });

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
    <SubPageLayout base="/directory" items={CONNECTIONS_ITEMS} activeKey={activeKey()} help={(p) => `connections.${p}`}>
      <Loading fallback={<SectionSkeleton grid={["people", "suggest", "hubs"].includes(activeKey())} />}>
        <Show
          when={groupId() !== null}
          fallback={<Dynamic component={SECTIONS[activeKey()]} />}
        >
          <PrivacyGroupDetail
            id={groupId()!}
            onDeleted={() => navigate("/directory/privacy-groups", { replace: true })}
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
