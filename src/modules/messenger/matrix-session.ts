// The stored Matrix login — no SDK import, so the chat button can ask
// "is there a session?" from any page without loading matrix-js-sdk.
// Keyed by hub channel so switching channels never mixes accounts. The access
// token never leaves this browser (the hub stores nothing). It sits in
// localStorage, which XSS could read, but so could it read the SDK's
// IndexedDB stores beside it.
import { createSignal, untrack } from "solid-js";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { frontendFeatureEnabled, getModule } from "@utsukta/spa-core/module-registry";
import { disabledFrontendModules } from "@utsukta/spa-core/store/disabled-frontend-modules";

export interface MatrixSession {
  uid: number;
  baseUrl: string;
  userId: string;
  deviceId: string;
  accessToken: string;
  /** Store prefix, per device. Absent on sessions from before it was. */
  db?: string;
  /** Connect when the hub opens, not only once Matrix is opened. */
  auto?: boolean;
}

const key = (uid: number) => `hz-matrix:${uid}`;
const currentUid = () => useAuth()()?.uid ?? 0;

export function loadSession(): MatrixSession | null {
  const uid = currentUid();
  if (!uid) return null;
  try {
    const s = JSON.parse(localStorage.getItem(key(uid)) ?? "null");
    return s?.accessToken ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(s: MatrixSession): void {
  try { localStorage.setItem(key(s.uid), JSON.stringify(s)); } catch { /* private mode: session lasts this tab */ }
}

export function clearSession(uid: number): void {
  try { localStorage.removeItem(key(uid)); } catch { /* nothing stored */ }
}

export const hasMatrixSession = () => !!loadSession();

/** The user's choice, kept with the login: see MatrixSession.auto. */
export function setAutoConnect(auto: boolean): void {
  const s = loadSession();
  if (s) saveSession({ ...s, auto });
}
export { currentUid };

/** client.ts sets these while a client runs in this tab, so a live session can
 *  be ended or asked from here without importing the SDK. */
export const live: { logout?: () => Promise<void>; unread?: () => number } = {};

/** Delete the SDK's sync + crypto databases whose name contains `match`. Not
 *  awaited: a delete waits for open connections, i.e. for the page to go. */
export async function dropDatabases(match: string): Promise<void> {
  const dbs = await indexedDB.databases?.().catch(() => []) ?? [];
  for (const d of dbs) if (d.name?.includes(match)) indexedDB.deleteDatabase(d.name);
}

/** Hub logout: sign every stored Matrix session out and wipe its token and
 *  E2EE keys from this browser — every channel's, since the account is leaving. */
export async function forgetMatrix(): Promise<void> {
  await live.logout?.().catch(() => {});
  try {
    for (const k of Object.keys(localStorage).filter((k) => k.startsWith("hz-matrix:"))) {
      const s = JSON.parse(localStorage.getItem(k) ?? "null") as MatrixSession | null;
      localStorage.removeItem(k);
      if (s?.accessToken && /^https?:\/\//.test(s.baseUrl)) {
        // keepalive: outlives the redirect to /login.
        void fetch(`${s.baseUrl.replace(/\/$/, "")}/_matrix/client/v3/logout`, {
          method: "POST", keepalive: true, headers: { Authorization: `Bearer ${s.accessToken}` },
        }).catch(() => {});
      }
    }
  } catch { /* storage unavailable: nothing was stored */ }
  await dropDatabases("hz-matrix-");
}

/** Database prefix for the SDK's sync + crypto stores. Per device: the crypto
 *  store is bound to one device id, so a new login reusing an old device's
 *  store fails with "the account in the store doesn't match". */
export const accountPrefix = (uid: number, userId: string) => `hz-matrix-${uid}-${userId}`;
export const dbPrefix = (s: MatrixSession) => s.db ?? accountPrefix(s.uid, s.userId);

/** The Matrix app (modules/matrix) is switched on for this user — Settings → Integrations. */
export const matrixEnabled = () =>
  !!getModule("matrix") && frontendFeatureEnabled(getModule("matrix")!.frontendFeature, "matrix", disabledFrontendModules());

// ── Unread conversations, for the menu ────────────────────────────────────────
// One browser tab runs Matrix (see claim() in matrix/client.ts). It tells the
// others its count, so the badge is the same in every tab.
type Count = { uid: number; n: number };
const [counts, setCounts] = createSignal<Record<number, number>>({});
const note = ({ uid, n }: Count) => setCounts((c) => ({ ...c, [uid]: n }));
const bus = new BroadcastChannel("hz-matrix");
bus.onmessage = ({ data }: MessageEvent<Count | "?">) => {
  if (data !== "?") note(data);
  else if (live.unread) tellUnread(live.unread());
};
bus.postMessage("?");

export function tellUnread(n: number): void {
  const count = { uid: untrack(currentUid), n };
  note(count);
  bus.postMessage(count);
}

export const matrixUnread = (): number => (matrixEnabled() && counts()[currentUid()]) || 0;
