// Zen counterpart to the activity heatmap: same data and cache key, drawn as
// an ASCII bonsai (see ./bonsai.ts for how it grows).

import { For, Show, createMemo } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { useI18n } from "@utsukta/spa-core/i18n";
import { WidgetShell } from "@ui/WidgetShell";
import { growBonsai, seasonOf, type Kind, type Season } from "./bonsai";

async function fetchActivity(nick: string): Promise<{ counts: Record<string, number>; first?: string | null } | null> {
  if (!nick) return null;
  const res = await apiFetch(`/spa/profile/${nick}/activity`);
  if (!res.ok) return null;
  return (await res.json()).data;
}

// cbonsai's colour pairs as theme tokens (no raw palette colours): 20 trunk
// (light brown), 21 branch (dark brown), 22/23 the two leaf colours per
// season, 24 bleached deadwood, 8 the pot. Bold = the brighter shade.
const LEAF: Record<Season, [string, string]> = {
  spring: ["text-success", "text-accent-txt"],
  summer: ["text-success", "text-success-txt"],
  autumn: ["text-warning", "text-danger"],
  winter: ["text-txt/70", "text-muted"],
};
function kindClass(k: Kind, season: Season): string {
  switch (k) {
    case "p20b": return "text-warning-txt";
    case "p20": return "text-warning-txt/80";
    case "p21b": return "text-warning-txt/70";
    case "p21": return "text-warning-txt/55";
    case "p22b": return LEAF[season][0];
    case "p22": return `${LEAF[season][0]} opacity-80`;
    case "p23b": return LEAF[season][1];
    case "p23": return `${LEAF[season][1]} opacity-80`;
    case "p24": return "text-subtle";
    case "bloom": return "text-accent";
    default: return "text-muted";
  }
}

export default function BonsaiWidget() {
  const nick = usePageNick();
  const { t } = useI18n();
  // Same name + fetcher as the heatmap, so both widgets share one request.
  const [data] = createAsyncResource("activity-heatmap", () => nick(), fetchActivity);

  const season = seasonOf(new Date().getMonth());
  const tree = createMemo(() => {
    const counts = data()?.counts ?? {};
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 29);
    const from = cutoff.toISOString().slice(0, 10);
    let year = 0, recent = 0, days = 0;
    for (const [d, n] of Object.entries(counts)) {
      year += n;
      if (d >= from) { recent += n; days++; }
    }
    const first = data()?.first;
    // Server datetimes are UTC "Y-m-d H:i:s".
    const ageDays = first ? (Date.now() - Date.parse(first.replace(" ", "T") + "Z")) / 86400000 : 0;
    return { recent, rows: growBonsai(nick() ?? "", ageDays, year, recent, days, season) };
  });
  const cls = (k: Kind) => kindClass(k, season);

  return (
    <AsyncBoundary quiet><Show when={data()}>
      <WidgetShell title={t("widgets.bonsai")}>
        <div class="@container px-(--ws-px) py-3">
          <pre
            role="img"
            aria-label={t("widgets.bonsai_recent", { count: tree().recent })}
            class="mx-auto w-fit max-w-full overflow-hidden font-mono leading-[1.15]"
            // monospace glyphs are ~0.6em wide: fit the cropped tree to the widget.
            style={{ "font-size": `min(11px, calc(100cqw / ${(tree().rows[0]?.reduce((n, r) => n + r.text.length, 0) ?? 40) * 0.62}))` }}
          >
            <For each={tree().rows}>
              {(row) => (
                <><For each={row}>{(run) => <span class={cls(run.kind)}>{run.text}</span>}</For>{"\n"}</>
              )}
            </For>
          </pre>
          <p class="text-xs text-muted mt-2 text-center">
            {t("widgets.bonsai_recent", { count: tree().recent })}
          </p>
        </div>
      </WidgetShell>
    </Show></AsyncBoundary>
  );
}
