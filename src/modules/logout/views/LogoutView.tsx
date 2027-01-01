import { onSettled } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { clearOfflineData } from "@utsukta/spa-core/lib/offline-fallback";
import { pageOwner } from "@utsukta/spa-core/lib/offline-owner";
import { clearMessageStore } from "@utsukta/spa-core/lib/message-store";
import { clearOutbox } from "@utsukta/spa-core/lib/outbox";
import { forgetMatrix } from "@/modules/messenger/matrix-session";
import { forgetJellyfin } from "@/modules/jellyfin/api";
import { forgetVault } from "@utsukta/spa-core/lib/vault";
import { useI18n } from "@utsukta/spa-core/i18n";

export default function LogoutView() {
  const { t } = useI18n();
  onSettled(() => { void (async () => {
    const leaving = pageOwner();
    // The session ends first, so that nothing still polling saves private data
    // again behind the clean-up.
    const out: { data?: { returned?: boolean } } | null =
      await apiFetch("/spa/logout", { method: "POST", body: "{}" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    // A delegate is handed back their own session, which goes on: only what
    // they saw as this channel goes.
    const only = out?.data?.returned ? leaving : undefined;
    // Even if that failed: the user asked to leave this device.
    const wipe: Promise<unknown>[] = [clearOfflineData(only), clearMessageStore(only)];
    if (only === undefined) {
      forgetJellyfin();
      // The unread badge on the installed app's icon outlives the page.
      (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {});
      wipe.push(clearOutbox(), forgetMatrix(), forgetVault());
    }
    await Promise.allSettled(wipe);
    // To the start page like core's own logout; it knows where to send whom,
    // but needs the hub for that. replace(): going Back to /logout would load
    // core's, and end the next session.
    window.location.replace(out ? "/" : "/login");
  })(); });

  return (
    <div class="hz-gate min-h-[60vh] flex items-center justify-center">
      <p class="text-sm text-muted">{t("auth.signing_out")}</p>
    </div>
  );
}
