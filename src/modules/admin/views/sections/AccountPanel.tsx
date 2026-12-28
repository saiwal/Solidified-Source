// One account, opened from the Accounts list: what it is, what can be changed,
// and — kept apart at the end — blocking and deleting.
import { createSignal, For, Show, untrack } from "solid-js";
import { MdOutlineClose } from "solid-icons/md";
import { setAccountServiceClass, setAccountExpires, setAccountPassword } from "../../api";
import type { AdminAccount, AdminServiceClass } from "../../types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Button, IconButton } from "@ui/Button";
import { CopyButton } from "@ui/CopyButton";
import { Field, Input, Select } from "@ui/Field";
import { Sheet } from "@ui/Sheet";
import { AccountBadges, ago, dateInput, day } from "./account-bits";

export default function AccountPanel(props: {
  account: AdminAccount;
  classes: AdminServiceClass[];
  busy: boolean;
  onBlock: () => void;
  onDelete: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  // Seeds: the form keeps its edits when the account behind it refreshes.
  const orig = untrack(() => ({
    id: props.account.account_id,
    serviceClass: props.account.account_service_class || "",
    expires: dateInput(props.account.account_expires),
  }));
  const [serviceClass, setServiceClass] = createSignal(orig.serviceClass);
  const [expires, setExpires] = createSignal(orig.expires);
  const [newPassword, setNewPassword] = createSignal("");
  const [confirmPassword, setConfirmPassword] = createSignal("");
  const [showPassword, setShowPassword] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal("");

  const changed = () =>
    serviceClass() !== orig.serviceClass || expires() !== orig.expires || !!newPassword();

  function generatePassword() {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const pw = btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, "").slice(0, 14);
    setNewPassword(pw);
    setConfirmPassword(pw);
    setShowPassword(true);
  }

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault();
    setError("");
    if (newPassword() && newPassword() !== confirmPassword()) {
      setError(t("admin.password_mismatch"));
      return;
    }
    setSaving(true);
    try {
      if (serviceClass() !== orig.serviceClass) await setAccountServiceClass(orig.id, serviceClass());
      if (expires() !== orig.expires) await setAccountExpires(orig.id, expires());
      if (newPassword()) await setAccountPassword(orig.id, newPassword());
      props.onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("ui.err_save"));
      setSaving(false);
    }
  }

  return (
    <Sheet onClose={props.onClose} label={t("admin.edit_account_title")} side="right" class="p-4 sm:p-5 space-y-6">
      <div class="space-y-2">
        <div class="flex items-start gap-1">
          <p class="min-w-0 flex-1 py-1 text-base font-semibold text-txt wrap-anywhere">{props.account.account_email}</p>
          <CopyButton value={() => props.account.account_email} label={t("ui.copy_address")} copiedLabel={t("ui.copied")} size="sm" />
          <IconButton label={t("layout.close")} size="sm" onClick={props.onClose}>
            <MdOutlineClose size={16} />
          </IconButton>
        </div>
        <div class="flex flex-wrap gap-1.5 empty:hidden"><AccountBadges account={props.account} /></div>
      </div>

      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
        <dt class="text-muted">{t("admin.col_channels")}</dt>
        <dd>
          <Show when={props.account.channel_list.length} fallback={<span class="text-muted">{t("admin.acc_no_channels")}</span>}>
            <ul class="space-y-1.5">
              <For each={props.account.channel_list}>
                {(ch) => (
                  <li class="min-w-0 wrap-anywhere">
                    <a href={`/channel/${ch.address}`} class="text-accent-txt hover:underline">{ch.name}</a>{" "}
                    <span class="text-xs text-muted">@{ch.address}</span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </dd>
        <dt class="text-muted">{t("admin.col_last_login")}</dt>
        <dd class="text-txt">{ago(props.account.account_lastlog, locale()) || t("admin.acc_never")}</dd>
        <dt class="text-muted">{t("admin.col_created")}</dt>
        <dd class="text-txt">{day(props.account.account_created, locale())}</dd>
      </dl>

      <form onSubmit={onSubmit} class="space-y-5">
        <Field label={t("admin.service_class_label")}>
          <Select class="w-full" onChange={(e) => setServiceClass(e.currentTarget.value)}>
            {/* `selected`, not a value on the select: the classes may land after it. */}
            <option value="" selected={!serviceClass()}>{t("admin.unrestricted_label")}</option>
            <For each={props.classes}>
              {(c) => (
                <option value={c.name} selected={c.name === serviceClass()}>
                  {c.name}{c.properties.price ? ` (${t("ui.per_month", { price: c.properties.price.toFixed(2) })})` : ""}
                </option>
              )}
            </For>
          </Select>
        </Field>

        <Field label={t("admin.expires_label")} hint={t("admin.expires_hint")}>
          <div class="flex items-center gap-2">
            <Input
              class="flex-1 min-w-0"
              type="date"
              value={expires()}
              onInput={(e) => setExpires(e.currentTarget.value)}
            />
            <Show when={expires()}>
              <Button variant="ghost" size="sm" onClick={() => setExpires("")}>{t("admin.clear_expiry")}</Button>
            </Show>
          </div>
        </Field>

        <div class="space-y-2">
          <Field label={t("admin.reset_password_label")} hint={t("admin.reset_password_hint")}>
            <div class="flex flex-wrap items-center gap-2">
              <Input
                class="flex-1 min-w-32"
                type={showPassword() ? "text" : "password"}
                value={newPassword()}
                onInput={(e) => setNewPassword(e.currentTarget.value)}
                placeholder={t("admin.new_password_label")}
                autocomplete="new-password"
              />
              <Show
                when={newPassword()}
                fallback={<Button variant="ghost" size="sm" onClick={generatePassword}>{t("admin.generate_password")}</Button>}
              >
                <Button variant="ghost" size="sm" onClick={() => setShowPassword((v) => !v)}>
                  {showPassword() ? t("admin.hide_password") : t("admin.show_password")}
                </Button>
              </Show>
            </div>
          </Field>
          <Show when={newPassword()}>
            <Input
              class="w-full"
              type={showPassword() ? "text" : "password"}
              value={confirmPassword()}
              onInput={(e) => setConfirmPassword(e.currentTarget.value)}
              placeholder={t("admin.confirm_password_label")}
              aria-label={t("admin.confirm_password_label")}
              autocomplete="new-password"
            />
          </Show>
        </div>

        <Show when={error()}>
          <p role="alert" class="text-sm text-danger-txt">{error()}</p>
        </Show>
        <Button type="submit" class="w-full" disabled={saving() || !changed()}>
          {saving() ? t("admin.saving") : t("admin.save")}
        </Button>
      </form>

      <div class="border-t border-rim pt-4">
        <Show
          when={!props.account.is_self}
          fallback={<p class="text-sm text-muted">{t("admin.acc_self_hint")}</p>}
        >
          <div class="flex flex-wrap gap-2">
            <Button variant="ghost" class="flex-1" disabled={props.busy} onClick={() => props.onBlock()}>
              {Number(props.account.blocked) > 0 ? t("admin.unblock") : t("admin.block")}
            </Button>
            <Button variant="danger" class="flex-1" disabled={props.busy} onClick={() => props.onDelete()}>
              {t("admin.delete")}
            </Button>
          </div>
        </Show>
      </div>
    </Sheet>
  );
}
