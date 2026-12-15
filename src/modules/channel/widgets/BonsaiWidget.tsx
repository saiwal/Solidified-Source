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

async function fetchActivity(nick: string): Promise<{ counts: Record<string, number> } | null> {
  if (!nick) return null;
  const res = await apiFetch(`/spa/profile/${nick}/activity`);
  if (!res.ok) return null;
  return (await res.json()).data;
}

const LEAF: Record<Season, string> = {
  spring: "text-success-txt",
  summer: "text-success-txt",
  autumn: "text-warning-txt",
  winter: "text-muted",
};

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
    return { recent, rows: growBonsai(nick() ?? "", year, recent, days, season) };
  });
  const cls = (k: Kind) =>
    k === "wood" ? "text-txt" : k === "leaf" ? LEAF[season] : k === "bloom" ? "text-accent-txt" : "text-muted";

  return (
    <AsyncBoundary quiet><Show when={data()}>
      <WidgetShell title={t("widgets.bonsai")}>
        <div class="@container px-(--ws-px) py-3">
          <pre
            role="img"
            aria-label={t("widgets.bonsai_recent", { count: tree().recent })}
            class="mx-auto w-fit max-w-full overflow-hidden font-mono text-[min(9px,calc(100cqw/27))] leading-[1.1]"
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
