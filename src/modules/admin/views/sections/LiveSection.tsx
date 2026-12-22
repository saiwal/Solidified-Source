import { For, Show } from "solid-js";
import SubPageContent from "@/shared/views/SubPageContent";
import { SaveBar } from "@/modules/settings/store/FormHelpers";
import { useSectionForm } from "@/modules/settings/store/useSectionForm";
import { useQueryClient } from "@utsukta/spa-core/lib/query";
import { toast } from "@utsukta/spa-core/store/toast";
import { useI18n } from "@utsukta/spa-core/i18n";
import { fetchAdminLive, saveAdminLive } from "../../api";
import type { AdminLive, LiveFeature } from "../../types";
import { Field, Input } from "@ui/Field";
import { Toggle } from "@ui/Toggle";
import { Card } from "@ui/Card";
import { Badge } from "@ui/Badge";
import { Button } from "@ui/Button";
import { CopyButton } from "@ui/CopyButton";

const FEATURES: LiveFeature[] = ["chat", "dm", "notify", "collab", "stream"];

// The form posts flat string fields; the features list travels as one switch each.
async function save(data: Partial<AdminLive>) {
  const p = data as unknown as Record<string, string>;
  const features = FEATURES.filter((f) => p[`feature_${f}`] !== "0");
  await saveAdminLive({ enabled: p.enabled !== "0", url: String(p.url ?? ""), internal: String(p.internal ?? ""), features });
}

const port = (d: AdminLive) => {
  try { return new URL(d.internal_url).port || "7789"; } catch { return "7789"; }
};

const systemd = (d: AdminLive) => `[Unit]
Description=Hubzilla live sidecar (spa-live)
After=network.target

[Service]
ExecStart=/usr/local/bin/bun ${d.server_path}
Environment=LIVE_SECRET=${d.secret}
Environment=HUB_URL=${d.hub_url}
Environment=LIVE_PORT=${port(d)}
User=www-data
Restart=always

[Install]
WantedBy=multi-user.target`;

const nginx = (d: AdminLive) => `location = /live {
    proxy_pass http://127.0.0.1:${port(d)};
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 1h;
}`;

const apache = (d: AdminLive) => `# needs mod_proxy and mod_proxy_wstunnel
ProxyPass /live ws://127.0.0.1:${port(d)}/live`;

export default function LiveSection() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { data, saving, handleSubmit } = useSectionForm<AdminLive>({
    section: "admin-live",
    fetcher: fetchAdminLive,
    saver: save,
    checkboxFields: ["enabled", ...FEATURES.map((f) => `feature_${f}`)],
  });

  async function regenerate() {
    if (!confirm(t("admin.live_new_secret_confirm"))) return;
    try {
      await saveAdminLive({ regenerate_secret: true });
      queryClient.invalidateQueries({ queryKey: ["settings", "admin-live"] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function block(host: string) {
    if (!confirm(t("admin.live_block_confirm", { host }))) return;
    try {
      await saveAdminLive({ block_host: host });
      toast.success(t("admin.live_blocked", { host }));
      queryClient.invalidateQueries({ queryKey: ["settings", "admin-live"] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <SubPageContent title={t("admin.live_title")} description={t("admin.live_desc")}>
      <Show when={data()} fallback={<div class="h-40 rounded-xl bg-elevated animate-pulse" />}>
        {(d) => (
          <div class="space-y-4">
            <Card class="p-5 space-y-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium">{t("admin.live_sidecar")}</span>
                <Show when={d().running} fallback={<Badge tone="warning">{t("admin.live_not_running")}</Badge>}>
                  <Badge tone="success">{t("admin.live_running")}</Badge>
                  <span class="text-sm text-muted">{t("admin.live_connected", { count: d().connections })}</span>
                </Show>
                <Show when={d().running && !d().enabled}>
                  <Badge tone="neutral">{t("admin.live_off_below")}</Badge>
                </Show>
              </div>
              <p class="text-sm text-muted">
                {t("admin.live_intro", { time: d().last_seen ?? t("admin.live_never") })}
              </p>
            </Card>

            <Show when={d().running}>
              <Card class="p-5 space-y-3">
                <h3 class="font-medium">{t("admin.live_hubs")}</h3>
                <p class="text-sm text-muted">
                  {t("admin.live_hubs_desc")}
                </p>
                <Show when={d().hubs.length} fallback={<p class="text-sm text-muted">{t("admin.live_nobody")}</p>}>
                  <div class="overflow-x-auto">
                    <table class="w-full text-sm">
                      <thead>
                        <tr class="text-left text-muted border-b border-border">
                          <th class="py-1.5 pr-3 font-medium">{t("admin.live_col_hub")}</th>
                          <th class="py-1.5 pr-3 font-medium text-right">{t("admin.live_col_observers")}</th>
                          <th class="py-1.5 pr-3 font-medium text-right">{t("admin.live_col_connections")}</th>
                          <th class="py-1.5" />
                        </tr>
                      </thead>
                      <tbody>
                        <For each={d().hubs}>
                          {(h) => (
                            <tr class="border-b border-border last:border-0">
                              <td class="py-1.5 pr-3 break-all">
                                <Show when={h.host} fallback={<span class="text-muted">{t("admin.live_unknown")}</span>}>
                                  {h.host === location.host ? <>{h.host} <span class="text-muted">{t("admin.live_this_hub")}</span></> : h.host}
                                </Show>
                              </td>
                              <td class="py-1.5 pr-3 text-right tabular-nums">{h.observers}</td>
                              <td class="py-1.5 pr-3 text-right tabular-nums">{h.conns}</td>
                              <td class="py-1.5 text-right">
                                <Show when={!h.blocked} fallback={<Badge tone="danger">{t("admin.blocked_badge")}</Badge>}>
                                  <Show when={h.host && h.host !== location.host}>
                                    <Button variant="ghost" size="sm" onClick={() => block(h.host)}>{t("admin.block")}</Button>
                                  </Show>
                                </Show>
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </Show>
              </Card>
            </Show>

            <Card class="p-5">
              <form onSubmit={handleSubmit} class="space-y-5">
                <Toggle name="enabled" value="1" label={t("admin.live_use")} checked={d().enabled}
                  hint={t("admin.live_use_hint")} />
                <fieldset class="space-y-3">
                  <legend class="text-sm font-medium mb-2">{t("admin.live_features")}</legend>
                  <For each={d().all_features}>
                    {(f) => (
                      <Toggle name={`feature_${f}`} value="1" label={t(`admin.live_feature_${f}`)} checked={d().features.includes(f)} />
                    )}
                  </For>
                </fieldset>
                <Field label={t("admin.live_public_url")} hint={t("admin.live_public_url_hint", { url: d().public_url })}>
                  <Input class="w-full" name="url" value={d().url} placeholder={d().public_url} />
                </Field>
                <Field label={t("admin.live_internal_url")} hint={t("admin.live_internal_url_hint", { url: "http://127.0.0.1:7789" })}>
                  <Input class="w-full" name="internal" value={d().internal} placeholder="http://127.0.0.1:7789" />
                </Field>
                <SaveBar saving={saving()} label={t("admin.save")} savingLabel={t("admin.saving")} />
              </form>
            </Card>

            <Card class="p-5 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="font-medium">{t("admin.live_setup")}</h3>
                <Button variant="ghost" onClick={regenerate}>{t("admin.live_new_secret")}</Button>
              </div>
              <p class="text-sm text-muted">
                {t("admin.live_setup_desc")}{" "}
                <a class="text-accent-txt underline" href="https://bun.sh" target="_blank" rel="noopener">{t("admin.live_get_bun")}</a>
              </p>
              <Snippet title={t("admin.live_systemd", { path: "/etc/systemd/system/hubzilla-live.service" })} text={systemd(d())} />
              <Snippet title={t("admin.live_nginx")} text={nginx(d())} />
              <Snippet title={t("admin.live_apache")} text={apache(d())} />
            </Card>
          </div>
        )}
      </Show>
    </SubPageContent>
  );
}

function Snippet(props: { title: string; text: string }) {
  const { t } = useI18n();
  return (
    <div class="space-y-1">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-medium">{props.title}</span>
        <CopyButton value={() => props.text} label={t("admin.copy")} copiedLabel={t("admin.copied")} />
      </div>
      <pre class="text-xs bg-elevated rounded-lg p-3 overflow-x-auto">{props.text}</pre>
    </div>
  );
}
