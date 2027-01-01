// "Linked from" — the items whose body links to the one on screen, via
// [[Title]] or a permalink. API: GET /spa/links/backlinks?path=<pathname>;
// the server works out the page's channel and filters for the viewer.
import { For, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { subjectNickFromPath } from "@utsukta/spa-core/store/site-config";
import { WidgetShell } from "@ui/WidgetShell";
import { ListRow } from "@ui/ListRow";
import { MdOutlineHub } from "solid-icons/md";
import { fetchBacklinks } from "../api";
import { NodeShape } from "../NodeShape";

// Single-item pages only; list/index pages have nothing to be linked to.
function itemPath(path: string, search: string): string | null {
  const seg = path.split("/").filter(Boolean);
  if ((seg[0] === "display" || seg[0] === "item") && seg.length === 2) return path;
  if ((seg[0] === "articles" || seg[0] === "cards") && seg.length === 3 && !["series", "deck"].includes(seg[2])) return path;
  if (seg[0] === "wiki" && seg.length === 4) return path;
  if (seg[0] === "page" && seg.length >= 3) return path;
  if (seg[0] === "notepad") {
    const note = new URLSearchParams(search).get("note");
    if (note && note !== "new") return `/notepad?note=${encodeURIComponent(note)}`;
  }
  return null;
}

export default function BacklinksWidget() {
  const { t } = useI18n();
  const location = useLocation();
  const [data] = createAsyncResource("links-backlinks", () => itemPath(location.pathname, location.search), fetchBacklinks);
  const nick = () => subjectNickFromPath(location.pathname);

  return (
    <AsyncBoundary quiet><Show when={itemPath(location.pathname, location.search) && data()?.from.length}>
      <WidgetShell
        title={t("graph.linked_from")}
        icon={<MdOutlineHub size={16} />}
        footer={
          <Show when={nick()}>
            <a href={`/graph/${nick()}`} class="text-xs text-accent-txt hover:underline">
              {t("nav.graph")}
            </a>
          </Show>
        }
      >
        <ul class="divide-y divide-rim [--row-px:var(--ws-px)]">
          <For each={data()!.from}>
            {(n) => (
              <li>
                <ListRow
                  href={n.url ?? undefined}
                  leading={<NodeShape type={n.type} class="mt-1.5 block" />}
                  title={<span class="block truncate font-medium">{n.title}</span>}
                  subtitle={t(`graph.type_${n.type}`)}
                />
              </li>
            )}
          </For>
        </ul>
      </WidgetShell>
    </Show></AsyncBoundary>
  );
}
