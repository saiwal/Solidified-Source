// The only file that imports matrix-js-sdk (plus alerts.ts and the views that
// receive its objects). Loaded only when Matrix is opened, or a moment after the
// page if the user chose that (messenger/index.ts); HEAVY_TOOLS in build-sw.mjs
// keeps it out of the SW precache, along with the 7.8 MB crypto wasm.
// Once started, the client keeps syncing across SPA navigation until reload or
// logout, or until another tab takes over, so coming back to it is instant.
import * as sdk from "matrix-js-sdk";
import {
  CryptoEvent, decodeRecoveryKey, deriveRecoveryKeyFromPassphrase, type VerificationRequest,
} from "matrix-js-sdk/lib/crypto-api/index.js";
import { createEffect, createRoot, createSignal, untrack } from "solid-js";
import { accountPrefix, clearSession, currentUid, dbPrefix, dropDatabases, live, loadSession, saveSession, tellUnread, type MatrixSession } from "../matrix-session";
import { watchAlerts } from "./alerts";

export { sdk };

const [client, setClient] = createSignal<sdk.MatrixClient | null>(null);
const [syncState, setSyncState] = createSignal<string>("");
/** Bumped on any room/timeline/decryption change; views read it to re-derive. */
const [tick, setTick] = createSignal(0);
export { client, syncState, tick };
/** The self-verification in progress (ours or another device's), shown as a modal. */
const [verification, setVerification] = createSignal<VerificationRequest | null>(null);
export { verification };
const bump = () => setTick((n) => n + 1);

// Set only while recover() runs; the SDK asks for it through the callback.
let pendingSecret: string | null = null;

// ── one tab at a time ─────────────────────────────────────────────────────────
// Two clients on one key store corrupt it (the SDK's warning on initRustCrypto),
// so the client runs in the browser tab that holds this lock. Opening Matrix in
// a tab takes it over; connecting in the background waits for its turn.
/** Set while this tab holds the lock; gives it back. */
let letGo: (() => void) | undefined;
/** Set while this tab waits in line for it. */
let queue: AbortController | undefined;
/** Another tab took Matrix over from this one. */
const [elsewhere, setElsewhere] = createSignal(false);
export { elsewhere };

/** Resolves once this tab has the lock (at once without Web Locks: nothing to ask). */
function claim(uid: number, opts: LockOptions): Promise<void> {
  if (letGo || !navigator.locks) return Promise.resolve();
  return new Promise((got, failed) => {
    let held = false;
    navigator.locks
      .request(`hz-matrix-${uid}`, opts, () => new Promise<void>((done) => {
        held = true;
        letGo = () => { letGo = undefined; done(); };
        got();
      }))
      .catch((e) => (held ? takenOver() : failed(e)));
  });
}

function takenOver(): void {
  const c = client();
  letGo = undefined;
  setClient(null);
  live.logout = live.unread = undefined;
  c?.stopClient();
  setElsewhere(true);
  // Carry on here once the other tab closes.
  void Promise.resolve(starting).catch(() => {}).then(connectQuietly);
}

let starting: Promise<void> | null = null;
const begin = (s: MatrixSession): Promise<void> => {
  queue?.abort();
  return (starting ??= claim(s.uid, { steal: true })
    .then(() => start(s))
    .catch((e) => { letGo?.(); throw e; })
    .finally(() => { starting = null; }));
};

/** Resume a stored session here (no-op if already running or none stored). */
export function resume(): Promise<void> {
  if (client()) return Promise.resolve();
  setElsewhere(false);
  const s = loadSession();
  return s ? begin(s) : Promise.resolve();
}

/** Resume it without taking it from another tab: now, or when that one is done. */
export async function connectQuietly(): Promise<void> {
  if (client() || starting || queue || !loadSession() || !navigator.locks) return;
  queue = new AbortController();
  // Not granted: Matrix was opened here by hand while we waited.
  const granted = await claim(currentUid(), { signal: queue.signal }).then(() => true, () => false);
  queue = undefined;
  if (!granted) return;
  setElsewhere(false);
  const s = loadSession();
  if (s) await begin(s);
  else letGo?.(); // signed out in the other tab
}

async function start(s: MatrixSession): Promise<void> {
  const lock = letGo;
  const store = new sdk.IndexedDBStore({ indexedDB: window.indexedDB, dbName: `${dbPrefix(s)}-sync`, localStorage: window.localStorage });
  const c = sdk.createClient({
    baseUrl: s.baseUrl,
    accessToken: s.accessToken,
    userId: s.userId,
    deviceId: s.deviceId,
    store,
    timelineSupport: true,
    cryptoCallbacks: {
      getSecretStorageKey: async ({ keys }) => {
        if (!pendingSecret) return null;
        const [id, info] = Object.entries(keys)[0];
        let key: Uint8Array<ArrayBuffer>;
        try {
          key = decodeRecoveryKey(pendingSecret);
        } catch (e) {
          if (!info.passphrase) throw e;
          key = await deriveRecoveryKeyFromPassphrase(pendingSecret, info.passphrase.salt, info.passphrase.iterations);
        }
        return [id, key];
      },
    },
  });
  await store.startup();
  await c.initRustCrypto({ cryptoDatabasePrefix: dbPrefix(s) });
  if (letGo !== lock) return c.stopClient(); // another tab was quicker
  c.on(sdk.ClientEvent.Sync, (state) => { setSyncState(state); bump(); });
  c.on(sdk.ClientEvent.Room, bump);
  c.on(sdk.RoomEvent.Timeline, bump);
  c.on(sdk.RoomEvent.Receipt, bump);
  c.on(sdk.RoomEvent.MyMembership, bump);
  c.on(sdk.RoomEvent.Name, bump);
  c.on(sdk.RoomEvent.Redaction, bump); // un-reactions, deleted messages
  c.on(sdk.RoomEvent.LocalEchoUpdated, bump); // a sent reaction/message gets its real id
  c.on(sdk.MatrixEventEvent.Decrypted, bump);
  c.on(sdk.ClientEvent.AccountData, bump); // muted rooms, which rooms are DMs
  watchAlerts(c);
  // Another of your sessions asks to verify this one.
  c.on(CryptoEvent.VerificationRequestReceived, (req) => {
    if (req.isSelfVerification && !verification()) setVerification(req);
  });
  c.on(CryptoEvent.UserTrustStatusChanged, bump);
  // After verification the other device gossips the backup key: pull the
  // backup in, so older encrypted history decrypts without the recovery key.
  c.on(CryptoEvent.KeyBackupDecryptionKeyCached, () => {
    const crypto = c.getCrypto();
    void crypto?.checkKeyBackupAndEnable()
      .then(() => crypto.restoreKeyBackup())
      .then(bump)
      .catch(() => {});
  });
  // An expired/revoked token: drop the session rather than retry forever.
  c.on(sdk.HttpApiEvent.SessionLoggedOut, () => { void logout(false); });
  await c.startClient({ initialSyncLimit: 20, lazyLoadMembers: true });
  if (letGo !== lock) return c.stopClient();
  setClient(c);
  live.logout = () => logout();
  live.unread = unreadRooms;
}

// ── unread ────────────────────────────────────────────────────────────────────

/** Unread messages in a room, by your account's notification rules (none in a
 *  muted one). An invitation counts as one until it's answered. */
export function unreadIn(r: sdk.Room): number {
  tick();
  const m = r.getMyMembership();
  return m === sdk.KnownMembership.Invite ? 1 : m === sdk.KnownMembership.Join ? r.getUnreadNotificationCount() : 0;
}
const unreadRooms = () => {
  tick(); // here too: right after connecting there's no room yet to read it for
  return client()?.getRooms().filter((r) => unreadIn(r) > 0).length ?? 0;
};
createRoot(() => createEffect(() => (client() ? unreadRooms() : null), (n) => { if (n !== null) tellUnread(n); }));
window.addEventListener("pagehide", () => { if (client()) tellUnread(0); });

/** Homeserver base url for a Matrix ID's server part, via .well-known. */
export async function discover(server: string): Promise<string> {
  try {
    const hs = (await sdk.AutoDiscovery.findClientConfig(server))["m.homeserver"];
    if (hs.state === sdk.AutoDiscovery.SUCCESS && hs.base_url) return hs.base_url;
  } catch { /* no well-known: try the server name itself */ }
  return `https://${server}`;
}

export const serverOf = (mxid: string) => mxid.slice(mxid.indexOf(":") + 1);

/** Which login methods the homeserver offers. */
export async function loginFlows(baseUrl: string): Promise<{ password: boolean; sso: boolean }> {
  const flows = (await sdk.createClient({ baseUrl }).loginFlows()).flows;
  return {
    password: flows.some((f) => f.type === "m.login.password"),
    sso: flows.some((f) => f.type === "m.login.sso" || f.type === "m.login.cas"),
  };
}

async function finishLogin(baseUrl: string, req: sdk.LoginRequest): Promise<void> {
  const r = await sdk.createClient({ baseUrl }).loginRequest({
    ...req,
    initial_device_display_name: `Hubzilla (${location.host})`,
  });
  const uid = currentUid();
  // A fresh device: earlier devices' stores for this account are orphans.
  await dropDatabases(accountPrefix(uid, r.user_id));
  const s: MatrixSession = {
    uid, baseUrl, userId: r.user_id, deviceId: r.device_id, accessToken: r.access_token,
    db: `${accountPrefix(uid, r.user_id)}-${r.device_id}`,
  };
  saveSession(s);
  await begin(s);
}

export function loginWithPassword(baseUrl: string, mxid: string, password: string): Promise<void> {
  return finishLogin(baseUrl, { type: "m.login.password", identifier: { type: "m.id.user", user: mxid }, password });
}

const SSO_KEY = "hz-matrix-sso";
/** Leave for the homeserver's SSO page; it comes back to `returnUrl`?loginToken=. */
export function startSso(baseUrl: string, returnUrl: string): void {
  try { sessionStorage.setItem(SSO_KEY, baseUrl); } catch { /* the return leg will fail visibly */ }
  location.href = sdk.createClient({ baseUrl }).getSsoLoginUrl(returnUrl, "sso");
}

export async function finishSso(token: string): Promise<void> {
  let baseUrl: string | null = null;
  try { baseUrl = sessionStorage.getItem(SSO_KEY); sessionStorage.removeItem(SSO_KEY); } catch { /* none */ }
  if (!baseUrl) throw new Error("SSO session lost");
  await finishLogin(baseUrl, { type: "m.login.token", token });
}

export async function logout(serverSide = true): Promise<void> {
  const c = client();
  const s = loadSession();
  if (c) tellUnread(0);
  setClient(null);
  live.logout = live.unread = undefined;
  if (s) clearSession(s.uid);
  // No running client (never started, or start failed): the keys are still on disk.
  if (!c) return void (s && await dropDatabases(dbPrefix(s)));
  // A homeserver that doesn't answer must not hold up the rest, nor the hub
  // logout waiting for it.
  if (serverSide) await Promise.race([c.logout(true).catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
  c.stopClient();
  if (s) await c.clearStores({ cryptoDatabasePrefix: dbPrefix(s) }).catch(() => {});
  letGo?.();
}

/** Unlock secret storage with a recovery key or passphrase: cross-signs this
 *  device and restores the key backup, so older encrypted history decrypts. */
export async function recover(secret: string): Promise<number> {
  const crypto = client()?.getCrypto();
  if (!crypto) throw new Error("no crypto");
  pendingSecret = secret.trim();
  try {
    await crypto.bootstrapCrossSigning({});
    await crypto.loadSessionBackupPrivateKeyFromSecretStorage();
    await crypto.checkKeyBackupAndEnable();
    const r = await crypto.restoreKeyBackup();
    bump();
    return r.imported;
  } finally {
    pendingSecret = null;
  }
}

/** Ask your other sessions (Element…) to verify this one. */
export async function startSelfVerification(): Promise<void> {
  const crypto = client()?.getCrypto();
  if (!crypto) throw new Error("no crypto");
  setVerification(await crypto.requestOwnUserVerification());
}
export const endVerification = () => setVerification(null);

export async function needsRecovery(): Promise<boolean> {
  const crypto = untrack(client)?.getCrypto(); // the callers decide when to ask again
  return !!crypto && !(await crypto.isCrossSigningReady());
}

// ── rooms ─────────────────────────────────────────────────────────────────────

function directMap(c: sdk.MatrixClient): Record<string, string[]> {
  return (c.getAccountData(sdk.EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>;
}

/** Room ids that are DMs, from m.direct. */
export function directRoomIds(c: sdk.MatrixClient): Set<string> {
  return new Set(Object.values(directMap(c)).flat());
}

/** Existing joined/invited DM with `mxid`, if there is one. */
export function findDirect(mxid: string): string | null {
  const c = client();
  if (!c) return null;
  for (const id of directMap(c)[mxid] ?? []) {
    const m = c.getRoom(id)?.getMyMembership();
    if (m === sdk.KnownMembership.Join || m === sdk.KnownMembership.Invite) return id;
  }
  return null;
}

/** Existing joined/invited DM with `mxid`, or a new encrypted one. */
export async function openDirect(mxid: string): Promise<string> {
  const c = client();
  if (!c) throw new Error("not logged in");
  const existing = findDirect(mxid);
  if (existing) return existing;
  const direct = directMap(c);
  const { room_id } = await c.createRoom({
    is_direct: true,
    invite: [mxid],
    preset: sdk.Preset.TrustedPrivateChat,
    initial_state: [{ type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } }],
  });
  await c.setAccountData(sdk.EventType.Direct, { ...direct, [mxid]: [...(direct[mxid] ?? []), room_id] } as never);
  return room_id;
}
