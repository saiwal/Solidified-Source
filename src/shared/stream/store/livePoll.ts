// src/shared/stream/store/livePoll.ts
//
// "Is there anything new?" for a stream: run `check` every updateInterval(),
// and — where the hub has the live layer (lib/live.ts) — right after an `item`
// event on `topic`, polling only as a slow safety net while the socket is up.
// Hidden tabs don't check; an event missed while hidden is checked on return.
import { updateInterval } from "@utsukta/spa-core/store/auth-store";
import { liveJoined, liveSubscribe } from "@utsukta/spa-core/lib/live";

const DEBOUNCE_MS = 1500;      // a delivery burst is one check
const SAFETY_MS = 5 * 60_000;  // poll this slowly while live

/** Starts polling; returns the stop. Call from outside a tracking scope. */
export function livePoll(check: () => unknown, topic: string | null): () => void {
  let stopped = false;
  let missed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let soon: ReturnType<typeof setTimeout> | undefined;
  const visible = () => document.visibilityState === "visible";

  // Ticks at the normal interval always; while live, a tick only checks once
  // the safety interval has passed. So a sidecar dying mid-session drops us
  // back to normal polling within one interval, not after a 5-minute wait.
  // "Live" means our topic is joined, not just an open socket: with no topic,
  // or one the token refused, nothing would nudge us, so keep the full rate.
  const live = () => topic !== null && liveJoined(topic);
  let last = Date.now();
  const schedule = () => {
    timer = setTimeout(async () => {
      if (visible() && (!live() || Date.now() - last >= SAFETY_MS)) {
        last = Date.now();
        await check();
      }
      // stop() may have run while the check was out: don't re-arm then.
      if (!stopped) schedule();
    }, updateInterval());
  };
  schedule();
  if (!topic) return () => { stopped = true; clearTimeout(timer); };

  const nudge = () => {
    if (!visible()) return void (missed = true);
    clearTimeout(soon);
    soon = setTimeout(() => { if (!stopped) { last = Date.now(); void check(); } }, DEBOUNCE_MS);
  };
  const onVisible = () => { if (missed && visible()) { missed = false; nudge(); } };
  const off = liveSubscribe(topic, (f) => { if (f.type === "item") nudge(); });
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(soon);
    off();
    document.removeEventListener("visibilitychange", onVisible);
  };
}
