import { apiError } from "@utsukta/spa-core/lib/fetch";
import { isAdmin } from "@utsukta/spa-core/store/auth-store";
import { createSignal, createEffect, onSettled, For, Show, untrack } from "solid-js";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n } from "@utsukta/spa-core/i18n";
import { WidgetShell } from "@ui/WidgetShell";
import type { PlotStyle } from "./PerfStatsConfig";

interface PerfStats {
  loadavg: [number, number, number];
  dbqueries: number;
  outqueue: number;
  queueworkers: number;
  workqsz: number;
  ts: number;
}

const POLL_INTERVAL = 5000;
const ENDPOINT = "/perfstats";
const MAX_POINTS = 30;

interface TimePoint {
  ts: number;
  la1: number; la5: number; la15: number;
  dbRate: number | null;
  outqueue: number;
  queueworkers: number;
  workqsz: number;
}

export default function PerfStatsPanel(props: { config?: Record<string, unknown> }) {
  return (
    <Show when={isAdmin()}>
      <PerfStatsPanelInner style={(props.config?.style as PlotStyle) ?? "area"} />
    </Show>
  );
}

function PerfStatsPanelInner(props: { style: PlotStyle }) {
  const { t, locale } = useI18n();
  const [points, setPoints] = createSignal<TimePoint[]>([]);
  const [latest, setLatest] = createSignal<PerfStats | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [age, setAge] = createSignal(0);

  let lastFetch = 0, lastTs = 0, lastQ = 0;

  async function fetchStats() {
    try {
      const res = await fetch(ENDPOINT, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw await apiError(res);
      const data: PerfStats = await res.json();

      let rate: number | null = null;
      if (lastTs !== 0) {
        const dt = data.ts - lastTs;
        const dq = data.dbqueries - lastQ;
        if (dt > 0) rate = Math.round(dq / dt);
      }
      lastTs = data.ts; lastQ = data.dbqueries;

      const pt: TimePoint = {
        ts: data.ts,
        la1: data.loadavg[0], la5: data.loadavg[1], la15: data.loadavg[2],
        dbRate: rate,
        outqueue: data.outqueue,
        queueworkers: data.queueworkers,
        workqsz: data.workqsz,
      };

      setPoints((prev) => [...prev.slice(-(MAX_POINTS - 1)), pt]);
      setLatest(data);
      setError(null);
      lastFetch = Date.now();
      setAge(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ui.load_failed"));
    }
  }

  // Only toast on the first error, not every polling cycle
  createEffect(error, (err, prev) => { if (err && !prev) toast.error(`${t("hq.server_performance")}: ${err}`); });

  onSettled(() => {
    fetchStats();
    const poll = setInterval(fetchStats, POLL_INTERVAL);
    const tick = setInterval(
      () => setAge(Math.round((Date.now() - lastFetch) / 1000)),
      1000
    );
    return () => { clearInterval(poll); clearInterval(tick); };
  });

  function Sparkline(p: { data: number[]; color: string }) {
    const W = 120, H = 28, pad = 2;
    const geom = () => {
      const vals = p.data;
      const max = Math.max(...vals, 0.01);
      const min = Math.min(...vals);
      const range = max - min || 1;
      // Fixed slot width (full buffer), anchored right: few points stay short and grow leftward.
      const step = (W - pad * 2) / (MAX_POINTS - 1);
      return vals.map((v, i) => ({
        x: W - pad - (vals.length - 1 - i) * step,
        y: H - pad - ((v - min) / range) * (H - pad * 2),
        w: step,
      }));
    };
    const path = () => {
      const pts = geom();
      if (pts.length < 2) return { line: "", area: "" };
      const f = (n: number) => n.toFixed(1);
      const line = props.style === "step"
        ? pts.map((q, i) => i === 0 ? `M${f(q.x)},${f(q.y)}` : `H${f(q.x)}V${f(q.y)}`).join("")
        : `M${pts.map((q) => `${f(q.x)},${f(q.y)}`).join("L")}`;
      const lastX = f(pts[pts.length - 1].x);
      return { line, area: `${line} L${lastX},${H - pad} L${f(pts[0].x)},${H - pad}Z` };
    };
    return (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        style={{ width: "100%", height: "28px", display: "block", overflow: "visible" }}
      >
        <Show when={props.style === "bars"}>
          <For each={geom()}>
            {(q) => <rect x={q.x - q.w * 0.35} y={q.y} width={q.w * 0.7} height={Math.max(H - pad - q.y, 0.5)} fill={p.color} opacity="0.8" />}
          </For>
        </Show>
        <Show when={props.style === "dots"}>
          {/* non-scaling stroke on a zero-length segment = a round dot that survives preserveAspectRatio="none" */}
          <For each={geom()}>
            {(q) => <path d={`M${q.x},${q.y}h0`} stroke={p.color} stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke" />}
          </For>
        </Show>
        <Show when={props.style === "area"}>
          <path d={path().area} fill={p.color} opacity="0.15" />
        </Show>
        <Show when={props.style === "area" || props.style === "line" || props.style === "step"}>
          <path
            d={path().line}
            fill="none"
            stroke={p.color}
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </Show>
      </svg>
    );
  }

  return (
    <WidgetShell
      title={t("hq.server_performance")}
      actions={
        latest() ? (
          <span class="flex items-center gap-1.5 text-xs text-muted">
            <span class={`w-1.5 h-1.5 rounded-full ${error() ? "bg-danger" : "bg-success animate-pulse"}`} />
            {error() ? t("hq.perf_error") : age() < 3 ? t("hq.perf_live") : new Intl.RelativeTimeFormat(locale(), { style: "narrow" }).format(-age(), "second")}
          </span>
        ) : undefined
      }
    >
      <div class="px-(--ws-px) py-3">

      {/* Skeleton */}
      <Show when={!latest()}>
        <div class="grid gap-2" style={{ "grid-template-columns": "repeat(auto-fit, minmax(120px, 1fr))" }}>
          <For each={[1,2,3,4,5,6]}>{() =>
            <div class="h-16 rounded-lg animate-pulse bg-elevated" />
          }</For>
        </div>
      </Show>

      {/* Cards */}
      <Show when={latest()} keyed>
        {(s) => {
          // Keyed on latest(): the cards rebuild per sample, and points()
          // grows in the same write.
          const pts = untrack(points);
          const lastPt = pts[pts.length - 1];

          const graphs = [
            { label: t("hq.perf_load", { n: 1 }),      value: s.loadavg[0].toFixed(2), color: "#60a5fa", data: pts.map(p => p.la1) },
            { label: t("hq.perf_load", { n: 5 }),      value: s.loadavg[1].toFixed(2), color: "#34d399", data: pts.map(p => p.la5) },
            { label: t("hq.perf_load", { n: 15 }),     value: s.loadavg[2].toFixed(2), color: "#a78bfa", data: pts.map(p => p.la15) },
            { label: t("hq.perf_db"), value: lastPt?.dbRate != null ? String(lastPt.dbRate) : "—", color: "#f59e0b", data: pts.filter(p => p.dbRate != null).map(p => p.dbRate as number) },
            { label: t("hq.perf_outqueue"),    value: String(s.outqueue),   color: "#f87171", data: pts.map(p => p.outqueue) },
            { label: t("hq.perf_workqueue"),   value: String(s.workqsz),    color: "#fb923c", data: pts.map(p => p.workqsz) },
          ];

          return (
            <div class="hz-ticker grid gap-2" style={{ "grid-template-columns": "repeat(auto-fit, minmax(120px, 1fr))" }}>
              <For each={graphs}>
                {(g) => (
                  <div class="hz-perf bg-elevated rounded-lg px-2.5 pt-2 pb-1.5 min-w-0 border border-rim">
                    <p class="hz-perf-label text-[0.6875rem] text-muted truncate mb-0.5">{g.label}</p>
                    <p class="hz-readout text-lg font-medium text-txt tabular-nums leading-tight">{g.value}</p>
                    <div class="mt-1 h-7">
                      <Show
                        when={g.data.length > 1}
                        fallback={<p class="text-[0.6875rem] text-muted leading-7">{t("hq.perf_collecting")}</p>}
                      >
                        <Sparkline data={g.data} color={g.color} />
                      </Show>
                    </div>
                  </div>
                )}
              </For>
            </div>
          );
        }}
      </Show>
    </div>
    </WidgetShell>
  );
}
