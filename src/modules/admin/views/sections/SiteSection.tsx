import { createSignal, For, Show } from "solid-js";
import { useQueryClient } from "@utsukta/spa-core/lib/query";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import SubPageContent from "@/shared/views/SubPageContent";
import { SaveBar } from "@/modules/settings/store/FormHelpers";
import {
  fetchAdminSite,
  saveAdminSite,
  fetchAdminThemes,
  uploadSiteLogo,
  removeSiteLogo,
} from "../../api";
import { useSectionForm } from "@/modules/settings/store/useSectionForm";
import type { AdminSite } from "../../types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import { Button } from "@ui/Button";
import { Field, Input, Select, Textarea } from "@ui/Field";
import { Toggle } from "@ui/Toggle";
import { Card } from "@ui/Card";

const REGISTER_POLICIES = [
  { value: 0, label: "admin.site_reg_closed" },
  { value: 1, label: "admin.site_reg_approval" },
  { value: 2, label: "admin.site_reg_open" },
] as const;

const ACCESS_POLICIES = [
  { value: 0, label: "admin.site_access_none" },
  { value: 1, label: "admin.site_access_paid" },
  { value: 2, label: "admin.site_access_free" },
  { value: 3, label: "admin.site_access_mixed" },
] as const;

const DIRECTORY_MODES = {
  1: "admin.site_dir_primary",
  2: "admin.site_dir_secondary",
  256: "admin.site_dir_standalone",
} as const;

// Keep a configured URL selectable even if it has dropped out of the site table,
// so opening this form and saving can't silently repoint the hub.
const dirChoices = (d: AdminSite) =>
  d.directory_server &&
  !d.directory_server_choices?.includes(d.directory_server)
    ? [d.directory_server, ...(d.directory_server_choices ?? [])]
    : (d.directory_server_choices ?? []);

const PERMISSION_ROLES = [
  { value: "personal", label: "admin.site_role_personal" },
  { value: "public", label: "admin.site_role_public" },
  { value: "group", label: "admin.site_role_group" },
  { value: "custom", label: "ui.custom" },
] as const;

export default function SiteSection() {
  const { t } = useI18n();
  const dirMode = (mode: number) => {
    const key = DIRECTORY_MODES[mode as keyof typeof DIRECTORY_MODES];
    return key ? t(key) : mode;
  };
  const [themes] = createQueryResource("admin-themes", fetchAdminThemes);

  const { data, saving, handleSubmit } = useSectionForm<AdminSite>({
    section: "admin-site",
    fetcher: fetchAdminSite,
    saver: saveAdminSite,
    numericFields: [
      "register_policy",
      "access_policy",
      "max_daily_registrations",
      "minimum_age",
      "register_sameip",
      "abandon_days",
      "maximagesize",
      "curl_timeout",
      "delivery_interval",
      "delivery_batch_count",
      "poll_interval",
      "maxloadavg",
      "default_expire_days",
      "active_expire_days",
    ],
    checkboxFields: [
      "login_on_homepage",
      "disable_discover_tab",
      "site_firehose",
      "open_pubstream",
      "publish_all",
      "no_community_page",
      "mirror_frontpage",
      "verify_email",
      "register_wo_email",
      "auto_channel_create",
      "invitation_only",
      "invitation_also",
      "sse_enabled",
      "feed_contacts",
      "fetch_replies",
      "verifyssl",
    ],
  });

  return (
    <SubPageContent
      title={t("admin.site_title")}
      description={t("admin.site_desc")}
    >
      <Show when={data()} fallback={<Skeleton />}>
        {(d) => (
          <form id="site-form" onSubmit={handleSubmit} class="space-y-5">
            <Card class="p-5 space-y-4">
              {/* ── Basic Identity ── */}
              <SectionHeading>{t("admin.site_basic")}</SectionHeading>
              <Field label={t("admin.site_name")}>
                <Input
                  class="w-full"
                  name="sitename"
                  value={d().sitename ?? ""}
                />
              </Field>
              <Field label={t("admin.site_location")} hint={t("admin.site_location_hint")}>
                <Input
                  class="w-full"
                  name="site_location"
                  value={d().site_location ?? ""}
                />
              </Field>
              <Field
                label={t("admin.site_banner")}
                hint={t("admin.site_banner_hint")}
              >
                <Input class="w-full" name="banner" value={d().banner ?? ""} />
              </Field>
              <Field
                label={t("admin.site_logo")}
                hint={t("admin.site_logo_hint")}
              >
                <SiteLogoField site={d()} />
              </Field>
              <Field
                label={t("admin.site_admininfo")}
                hint={t("admin.site_admininfo_hint")}
              >
                <Textarea class="w-full" name="admininfo" rows={3}>
                  {d().admininfo ?? ""}
                </Textarea>
              </Field>
              <Field
                label={t("ui.site_info")}
                hint={t("admin.site_info_hint")}
              >
                <Textarea class="w-full" name="siteinfo" rows={3}>
                  {d().siteinfo ?? ""}
                </Textarea>
              </Field>
              <Field
                label={t("admin.site_language")}
                hint={t("admin.site_language_hint")}
              >
                <Input
                  class="w-full"
                  name="language"
                  value={d().language ?? "en"}
                />
              </Field>
              <Field
                label={t("admin.site_theme")}
                hint={t("admin.site_theme_hint")}
              >
                <div class="flex gap-2 items-center">
                  <Select class="w-full flex-1" name="theme">
                    <Show
                      when={themes()?.themes?.length}
                      fallback={
                        <option value={d().theme ?? "redbasic"}>
                          {d().theme ?? "redbasic"}
                        </option>
                      }
                    >
                      {themes()!.themes.map((th) => (
                        <option
                          value={th.name}
                          selected={(d().theme ?? "redbasic") === th.name}
                          disabled={!th.compatible}
                        >
                          {th.name}
                          {th.experimental ? ` (${t("admin.experimental_badge")})` : ""}
                          {!th.compatible ? ` (${t("admin.incompatible_badge")})` : ""}
                        </option>
                      ))}
                    </Show>
                  </Select>
                  <a
                    href="/admin/themes"
                    class="shrink-0 px-3 py-2 text-sm rounded-lg border border-rim
                         text-muted hover:text-txt hover:bg-elevated transition-colors"
                  >
                    {t("widgets.configure_widget")}
                  </a>
                </div>
              </Field>
              <Field label={t("admin.site_perm_role")}>
                <Select class="w-full" name="default_permissions_role">
                  {PERMISSION_ROLES.map((r) => (
                    <option
                      value={r.value}
                      selected={
                        (d().default_permissions_role ?? "personal") === r.value
                      }
                    >
                      {t(r.label)}
                    </option>
                  ))}
                </Select>
              </Field>

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Registration ── */}
              <SectionHeading>{t("admin.site_registration")}</SectionHeading>
              <Field label={t("admin.site_reg_policy")}>
                <Select class="w-full" name="register_policy">
                  {REGISTER_POLICIES.map((p) => (
                    <option
                      value={p.value}
                      selected={(d().register_policy ?? 0) === p.value}
                    >
                      {t(p.label)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={t("admin.site_reg_text")}
                hint={t("admin.site_reg_text_hint")}
              >
                <Textarea class="w-full" name="register_text" rows={3}>
                  {d().register_text ?? ""}
                </Textarea>
              </Field>
              <Field
                label={t("admin.site_max_daily")}
                hint={t("admin.site_unlimited_default", { n: 50 })}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="max_daily_registrations"
                  value={d().max_daily_registrations ?? 50}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_same_ip")}
                hint={t("admin.site_unlimited_default", { n: 3 })}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="register_sameip"
                  value={d().register_sameip ?? 3}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_min_age")}
                hint={t("admin.site_min_age_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="minimum_age"
                  value={d().minimum_age ?? 13}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_abandon")}
                hint={t("admin.site_abandon_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="abandon_days"
                  value={d().abandon_days ?? 0}
                  min={0}
                />
              </Field>
              <Toggle
                name="verify_email"
                label={t("admin.site_verify_email")}
                checked={d().verify_email ?? false}
              />
              <Toggle
                name="register_wo_email"
                label={t("admin.site_no_email")}
                checked={d().register_wo_email ?? false}
              />
              <Toggle
                name="auto_channel_create"
                label={t("admin.site_auto_channel")}
                checked={d().auto_channel_create ?? true}
              />
              <Toggle
                name="invitation_only"
                label={t("admin.site_invite_only")}
                checked={d().invitation_only ?? false}
              />
              <Toggle
                name="invitation_also"
                label={t("admin.site_invite_also")}
                checked={d().invitation_also ?? false}
              />

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Access Policy ── */}
              <SectionHeading>{t("admin.site_access")}</SectionHeading>
              <Field
                label={t("admin.site_access_type")}
                hint={t("admin.site_access_type_hint")}
              >
                <Select class="w-full" name="access_policy">
                  {ACCESS_POLICIES.map((p) => (
                    <option
                      value={p.value}
                      selected={(d().access_policy ?? 2) === p.value}
                    >
                      {t(p.label)}
                    </option>
                  ))}
                </Select>
              </Field>

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Visibility & Streams ── */}
              <SectionHeading>{t("admin.site_visibility")}</SectionHeading>
              <Toggle
                name="login_on_homepage"
                label={t("admin.site_login_home")}
                checked={d().login_on_homepage ?? false}
              />
              <Toggle
                name="disable_discover_tab"
                label={t("admin.site_no_discover")}
                checked={d().disable_discover_tab ?? true}
              />
              <Toggle
                name="site_firehose"
                label={t("admin.site_firehose")}
                checked={d().site_firehose ?? false}
              />
              <Toggle
                name="open_pubstream"
                label={t("admin.site_open_pubstream")}
                checked={d().open_pubstream ?? false}
              />
              <Toggle
                name="publish_all"
                label={t("admin.site_publish_all")}
                checked={d().publish_all ?? false}
              />
              <Toggle
                name="no_community_page"
                label={t("admin.site_no_community")}
                checked={d().no_community_page ?? false}
              />

              <Field
                label={t("admin.site_frontpage")}
                hint={t("admin.site_frontpage_hint")}
              >
                <Input
                  class="w-full"
                  name="frontpage"
                  value={d().frontpage ?? ""}
                />
              </Field>
              <Toggle
                name="mirror_frontpage"
                label={t("admin.site_mirror_frontpage")}
                checked={d().mirror_frontpage ?? false}
              />
              <Field
                label={t("admin.site_sellpage")}
                hint={t("admin.site_sellpage_hint")}
              >
                <Input
                  class="w-full"
                  name="site_sellpage"
                  value={d().site_sellpage ?? ""}
                />
              </Field>
              <Field
                label={t("admin.site_first_page")}
                hint={t("admin.site_first_page_hint")}
              >
                <Input
                  class="w-full"
                  name="first_page"
                  value={d().first_page ?? "profiles"}
                />
              </Field>
              <Field
                label={t("admin.site_friend_domains")}
                hint={t("admin.site_friend_domains_hint")}
              >
                <Input
                  class="w-full"
                  name="allowed_sites"
                  value={d().allowed_sites ?? ""}
                />
              </Field>

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Public Stream Filters ── */}
              <SectionHeading>{t("admin.site_ps_filters")}</SectionHeading>
              <Field
                label={t("admin.site_ps_incl")}
                hint={t("connection.filter_incl_hint")}
              >
                <Textarea class="w-full" name="pubstream_incl" rows={3}>
                  {d().pubstream_incl ?? ""}
                </Textarea>
              </Field>
              <Field
                label={t("admin.site_ps_excl")}
                hint={t("connection.filter_excl_hint")}
              >
                <Textarea class="w-full" name="pubstream_excl" rows={3}>
                  {d().pubstream_excl ?? ""}
                </Textarea>
              </Field>

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Directory ── */}
              <SectionHeading>{t("nav.directory")}</SectionHeading>
              <Show
                when={d().directory_mode === 0}
                fallback={
                  <p class="text-sm text-muted">
                    {t("admin.site_dir_own", { mode: dirMode(d().directory_mode), realm: d().directory_realm })}
                  </p>
                }
              >
                <Field
                  label={t("admin.site_dir_server")}
                  hint={`Realm: ${d().directory_realm}`}
                >
                  <Select class="w-full" name="directory_server">
                    <For each={dirChoices(d())}>
                      {(url) => (
                        <option
                          value={url}
                          selected={d().directory_server === url}
                        >
                          {url}
                        </option>
                      )}
                    </For>
                  </Select>
                </Field>
              </Show>

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Email ── */}
              <SectionHeading>{t("admin.col_email")}</SectionHeading>
              <Field label={t("admin.site_from_email")}>
                <Input
                  class="w-full"
                  type="email"
                  name="from_email"
                  value={d().from_email ?? ""}
                />
              </Field>
              <Field label={t("admin.site_from_name")}>
                <Input
                  class="w-full"
                  name="from_email_name"
                  value={d().from_email_name ?? ""}
                />
              </Field>
              <Field label={t("admin.site_reply_to")}>
                <Input
                  class="w-full"
                  type="email"
                  name="reply_address"
                  value={d().reply_address ?? ""}
                />
              </Field>

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Behavior ── */}
              <SectionHeading>{t("admin.site_behavior")}</SectionHeading>
              <Toggle
                name="sse_enabled"
                label={t("admin.site_sse")}
                checked={d().sse_enabled ?? false}
              />
              <Toggle
                name="feed_contacts"
                label={t("admin.site_feeds")}
                checked={d().feed_contacts ?? false}
              />
              <Toggle
                name="fetch_replies"
                label={t("admin.site_fetch_replies")}
                hint={t("admin.site_fetch_replies_hint")}
                checked={d().fetch_replies ?? false}
              />

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Upload limits ── */}
              <SectionHeading>{t("admin.site_upload_limits")}</SectionHeading>
              <Field label={t("admin.site_max_image")} hint={t("admin.site_no_limit")}>
                <Input
                  class="w-full"
                  type="number"
                  name="maximagesize"
                  value={d().maximagesize ?? 0}
                  min={0}
                />
              </Field>

            </Card>
            <Card class="p-5 space-y-4">
              {/* ── Advanced ── */}
              <SectionHeading>{t("admin.site_advanced")}</SectionHeading>
              <Toggle
                name="verifyssl"
                label={t("admin.site_verify_ssl")}
                checked={d().verifyssl ?? true}
              />
              <Field label={t("admin.site_proxy")}>
                <Input class="w-full" name="proxy" value={d().proxy ?? ""} />
              </Field>
              <Field label={t("admin.site_proxy_user")}>
                <Input
                  class="w-full"
                  name="proxyuser"
                  value={d().proxyuser ?? ""}
                />
              </Field>
              <Field
                label={t("admin.site_timeout")}
                hint={t("admin.site_timeout_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="curl_timeout"
                  value={d().curl_timeout ?? 60}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_delivery_interval")}
                hint={t("admin.site_delivery_interval_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="delivery_interval"
                  value={d().delivery_interval ?? 2}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_batch")}
                hint={t("admin.site_batch_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="delivery_batch_count"
                  value={d().delivery_batch_count ?? 1}
                  min={1}
                />
              </Field>
              <Field
                label={t("admin.site_poll_interval")}
                hint={t("admin.site_poll_interval_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="poll_interval"
                  value={d().poll_interval ?? 2}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_max_load")}
                hint={t("admin.site_max_load_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="maxloadavg"
                  value={d().maxloadavg ?? 50}
                  min={1}
                />
              </Field>
              <Field
                label={t("admin.site_expire")}
                hint={t("admin.site_expire_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="default_expire_days"
                  value={d().default_expire_days ?? 30}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_keep_active")}
                hint={t("admin.site_keep_active_hint")}
              >
                <Input
                  class="w-full"
                  type="number"
                  name="active_expire_days"
                  value={d().active_expire_days ?? 7}
                  min={0}
                />
              </Field>
              <Field
                label={t("admin.site_imagick")}
                hint={t("admin.site_imagick_hint")}
              >
                <Input
                  class="w-full"
                  name="imagick_path"
                  value={d().imagick_path ?? ""}
                />
              </Field>

              <SaveBar
                saving={saving()}
                label={t("admin.save")}
                savingLabel={t("admin.saving")}
              />
            </Card>
          </form>
        )}
      </Show>
    </SubPageContent>
  );
}

function SectionHeading(props: { children: any }) {
  return (
    <h3 class="text-xs font-semibold uppercase tracking-wider text-muted pt-1">
      {props.children}
    </h3>
  );
}

function SiteLogoField(props: { site: AdminSite }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = createSignal(false);
  const [progress, setProgress] = createSignal(0);
  let fileInput: HTMLInputElement | undefined;

  async function handleFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    setUploading(true);
    setProgress(0);
    try {
      await uploadSiteLogo(file, setProgress);
      toast.success(t("admin.site_logo_updated"));
      await queryClient.invalidateQueries({
        queryKey: ["settings", "admin-site"],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ui.err_upload"));
    } finally {
      setUploading(false);
      input.value = "";
    }
  }

  async function handleRemove() {
    setUploading(true);
    try {
      await removeSiteLogo();
      toast.success(t("admin.site_logo_removed"));
      await queryClient.invalidateQueries({
        queryKey: ["settings", "admin-site"],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ui.err_remove"));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div class="flex items-center gap-4">
      <Card class="w-16 h-16 flex items-center justify-center overflow-hidden shrink-0">
        <Show
          when={props.site.sitelogo_192}
          fallback={<span class="text-xs text-muted">{t("admin.site_logo_none")}</span>}
        >
          <img
            src={props.site.sitelogo_192}
            alt={t("admin.site_logo")}
            class="w-full h-full object-contain"
          />
        </Show>
      </Card>
      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <Button
            variant="ghost"
            disabled={uploading()}
            onClick={() => fileInput?.click()}
          >
            {uploading() ? `${t("editor.uploading")} ${progress()}%` : t("editor.attach_upload")}
          </Button>
          <Show when={props.site.sitelogo_192}>
            <Button
              variant="ghost"
              disabled={uploading()}
              onClick={handleRemove}
            >
              {t("ui.remove")}
            </Button>
          </Show>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          class="hidden"
          onChange={handleFile}
        />
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <Card class="p-5 space-y-4 animate-pulse">
      {Array.from({ length: 8 }, () => (
        <div class="space-y-1.5">
          <div class="h-3.5 w-24 rounded bg-elevated" />
          <div class="h-9 w-full rounded-lg bg-elevated" />
        </div>
      ))}
    </Card>
  );
}
