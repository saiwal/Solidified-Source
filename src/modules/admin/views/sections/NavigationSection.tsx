import { Show, createSignal } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useQuery, useQueryClient } from "@utsukta/spa-core/lib/query";
import { toast } from "@utsukta/spa-core/store/toast";
import SubPageContent from "@/shared/views/SubPageContent";
import { Button } from "@ui/Button";
import { Card } from "@ui/Card";
import { Toggle } from "@ui/Toggle";
import { fetchAdminNav, saveAdminNav } from "../../api";

const KEY = ["settings", "admin-navigation"] as const;

/** The nav a new channel starts with: a copy of the admin's own (Api/NavDefaults.php). */
export default function NavigationSection() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const query = useQuery(() => ({ queryKey: KEY, queryFn: fetchAdminNav }));
  const [withLinks, setWithLinks] = createSignal(false);
  const [busy, setBusy] = createSignal(false);

  // Sent in UTC, without saying so.
  const date = (saved: string) => new Date(`${saved.replace(" ", "T")}Z`).toLocaleDateString(locale(), { dateStyle: "long" });

  async function save(body: { action: "copy"; links: boolean } | { action: "clear" }, done: string) {
    setBusy(true);
    try {
      queryClient.setQueryData(KEY, await saveAdminNav(body));
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.error_title"));
    }
    setBusy(false);
  }

  return (
    <SubPageContent title={t("admin.nav_title")} description={t("admin.nav_desc")}>
      <Show when={query.data} fallback={<div class="h-40 rounded-xl bg-elevated animate-pulse" />}>
        {(d) => (
          <div class="space-y-4">
            <Card class="p-5 space-y-3">
              <Show when={d().default} fallback={<p class="text-sm">{t("admin.nav_none")}</p>}>
                {(now) => (
                  <>
                    <p class="text-sm">{t("admin.nav_set", { date: date(now().saved) })}</p>
                    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                      <dt class="text-muted">{t("admin.nav_favorites")}</dt>
                      <dd>{now().favorites}</dd>
                      <dt class="text-muted">{t("admin.nav_groups")}</dt>
                      <dd class="min-w-0 break-words">{now().groups.join(", ") || "–"}</dd>
                      <dt class="text-muted">{t("admin.nav_links")}</dt>
                      <dd class="min-w-0 break-words">{now().links.map((l) => l.name).join(", ") || "–"}</dd>
                    </dl>
                    <Button variant="ghost" size="sm" disabled={busy()} onClick={() => void save({ action: "clear" }, t("admin.nav_cleared"))}>
                      {t("admin.nav_clear")}
                    </Button>
                  </>
                )}
              </Show>
            </Card>

            <Card class="p-5 space-y-4">
              <p class="text-sm text-muted">
                {t("admin.nav_how")}{" "}
                <a class="text-accent-txt underline" href="/settings/navigation">{t("admin.nav_how_link")}</a>
              </p>
              <Show when={d().my_links.length}>
                <Toggle
                  name="links"
                  label={t("admin.nav_with_links")}
                  hint={t("admin.nav_with_links_hint", { names: d().my_links.map((l) => l.name).join(", ") })}
                  checked={withLinks()}
                  onChange={setWithLinks}
                />
              </Show>
              <Button disabled={busy()} onClick={() => void save({ action: "copy", links: withLinks() }, t("admin.nav_copied"))}>
                {t("admin.nav_copy")}
              </Button>
            </Card>
          </div>
        )}
      </Show>
    </SubPageContent>
  );
}
