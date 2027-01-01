import { onCleanup, createEffect, untrack } from "solid-js";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { notifCount } from "@utsukta/spa-core/lib/notificationCount";
import { OUTBOX_EVENT, flushOutbox, setOutboxOwner, type OutboxEvent } from "@utsukta/spa-core/lib/outbox";
import { REACHABILITY_EVENT, isOwnWorker, keepBootAnswers } from "@utsukta/spa-core/lib/offline-fallback";
import { OWNER_EVENT } from "@utsukta/spa-core/lib/offline-owner";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { openComposer } from "@/shared/views/modal-host";

/** The manifest's share_target (Handlers/Manifest.php) lands on
 *  /hq?share_title=…&share_text=…&share_url=…; turns those into a post body.
 *  Android puts a shared link in `text` as often as in `url`, so both go in. */
export function sharedBody(params: URLSearchParams): string {
  const get = (k: string) => params.get(k)?.trim() ?? "";
  const [title, text, url] = [get("share_title"), get("share_text"), get("share_url")];
  // A link that is already inside the text isn't repeated.
  return [title, text, text.includes(url) ? "" : url].filter(Boolean).join("\n\n");
}

export function usePWA() {
  const { t } = useI18n();
  const auth = useAuth();
  const handler = () => { if (!isOwnWorker()) toast.info(t("ui.pwa_update"), 0, () => window.location.reload()); };
  window.addEventListener("pwa-update-available", handler);
  onCleanup(() => window.removeEventListener("pwa-update-available", handler));

  // Another tab switched the channel: this page still shows the old one, but
  // whatever is done here now happens as the new one.
  const onOwner = () => toast.warning(t("ui.session_changed"), 0, () => window.location.reload());
  window.addEventListener(OWNER_EVENT, onOwner);
  onCleanup(() => window.removeEventListener(OWNER_EVENT, onOwner));

  // Offline outbox (spa-core lib/outbox.ts): say what happened to a queued
  // post, and send the queue at login and whenever the hub answers again.
  const onOutbox = (e: Event) => {
    const d = (e as CustomEvent<OutboxEvent>).detail;
    if (d.kind === "queued") toast.info(t("ui.outbox_queued"));
    else if (d.kind === "sent") toast.success(t("ui.outbox_sent", { count: String(d.count) }));
    else if (d.kind === "waiting") toast.warning(t("ui.outbox_waiting", { error: d.error }), 0);
    else toast.error(t("ui.outbox_failed", { error: d.error }), 0, () => void navigator.clipboard?.writeText(d.body));
  };
  const flush = () =>
    void flushOutbox((path, body, who) =>
      apiFetch(path, { method: "POST", body, headers: { "X-Spa-Observer": who } }, false)).catch(() => {});
  const onReachable = (e: Event) => { if ((e as CustomEvent<boolean>).detail) flush(); };
  window.addEventListener(OUTBOX_EVENT, onOutbox);
  window.addEventListener(REACHABILITY_EVENT, onReachable);
  onCleanup(() => {
    window.removeEventListener(OUTBOX_EVENT, onOutbox);
    window.removeEventListener(REACHABILITY_EVENT, onReachable);
  });

  // A visitor from another hub can comment here too, so theirs count as well.
  createEffect(
    () => auth()?.hash || auth()?.observerHash || "",
    (who) => {
      setOutboxOwner(who);
      flush();
      if (who) void keepBootAnswers().catch(() => {});
    },
  );

  // The installed app's icon carries the unread count, like a native app's.
  // Chromium only (and only once installed); elsewhere the API is absent.
  createEffect(notifCount, (n) => {
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    (n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {});
  });

  // Without persistence the browser may evict the whole offline archive
  // under storage pressure (Safari also after 7 days without a visit). Asked
  // only when logged in — there is nothing worth keeping before — and only
  // until granted: Firefox shows a prompt, and remembers the answer.
  createEffect(
    () => auth()?.uid ?? 0,
    (uid) => {
      if (!uid || !navigator.storage?.persist) return;
      navigator.storage.persisted()
        .then((done) => done || navigator.storage.persist())
        .catch(() => {});
    },
  );

  // Waits for auth: the composer needs the channel id, and a logged-out share
  // has nowhere to post. Params are stripped once used so a reload doesn't
  // open a second composer.
  createEffect(
    () => auth()?.uid ?? 0,
    (uid) => {
      if (!uid) return;
      const params = new URLSearchParams(location.search);
      const body = sharedBody(params);
      if (!body) return;
      for (const k of ["share_title", "share_text", "share_url"]) params.delete(k);
      const qs = params.toString();
      history.replaceState(history.state, "", location.pathname + (qs ? `?${qs}` : "") + location.hash);
      openComposer({
        kind: "post",
        scope: "post:share",
        title: untrack(() => t("editor.new_post")), // one-shot label
        props: { profileUid: uid, scopeKey: "post:share", initialBody: body },
      });
    },
  );
}
