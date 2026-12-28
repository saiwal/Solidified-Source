// One channel, opened from the Channels list: whose it is, its two switches,
// and — kept apart at the end — deleting it.
import { Show } from "solid-js";
import { MdOutlineClose } from "solid-icons/md";
import type { AdminChannel } from "../../types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Avatar } from "@ui/Avatar";
import { Badge } from "@ui/Badge";
import { Button, IconButton } from "@ui/Button";
import { Sheet } from "@ui/Sheet";
import { Toggle } from "@ui/Toggle";
import { ago, day, setAccountsView } from "./account-bits";

/** Only what is out of the ordinary about a channel. */
export function ChannelBadges(props: { channel: AdminChannel }) {
  const { t } = useI18n();
  return (
    <>
      <Show when={props.channel.is_self}><Badge size="sm" tone="accent">{t("admin.acc_you")}</Badge></Show>
      <Show when={props.channel.blocked}><Badge size="sm" tone="danger">{t("admin.ch_censored")}</Badge></Show>
      <Show when={props.channel.allowcode}><Badge size="sm" tone="warning">{t("admin.ch_code")}</Badge></Show>
    </>
  );
}

export default function ChannelPanel(props: {
  channel: AdminChannel;
  busy: boolean;
  onCensor: (on: boolean) => Promise<unknown>;
  onCode: (on: boolean) => Promise<unknown>;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <Sheet onClose={props.onClose} label={props.channel.channel_name} side="right" class="p-4 sm:p-5 space-y-6">
      <div class="space-y-2">
        <div class="flex items-start gap-3">
          <Avatar src={props.channel.photo} name={props.channel.channel_name} size={10} class="shrink-0" />
          <div class="min-w-0 flex-1">
            <p class="text-base font-semibold text-txt wrap-anywhere">{props.channel.channel_name}</p>
            <a href={`/channel/${props.channel.channel_address}`} class="text-sm text-accent-txt hover:underline wrap-anywhere">
              @{props.channel.channel_address}
            </a>
          </div>
          <IconButton label={t("layout.close")} size="sm" onClick={props.onClose}>
            <MdOutlineClose size={16} />
          </IconButton>
        </div>
        <div class="flex flex-wrap gap-1.5 empty:hidden"><ChannelBadges channel={props.channel} /></div>
      </div>

      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
        <Show when={props.channel.account_email}>
          <dt class="text-muted">{t("admin.ch_account")}</dt>
          <dd class="wrap-anywhere">
            <a
              href="/admin/accounts"
              class="text-accent-txt hover:underline"
              onClick={() => setAccountsView((v) => ({ ...v, tab: "all", search: props.channel.account_email, page: 0 }))}
            >
              {props.channel.account_email}
            </a>
          </dd>
        </Show>
        <dt class="text-muted">{t("admin.col_last_active")}</dt>
        <dd class="text-txt">{day(props.channel.channel_active, locale())}</dd>
        <dt class="text-muted">{t("admin.col_last_post")}</dt>
        <dd class="text-txt">{ago(props.channel.channel_lastpost, locale()) || t("admin.acc_never")}</dd>
        <dt class="text-muted">{t("admin.col_created")}</dt>
        <dd class="text-txt">{day(props.channel.channel_created, locale())}</dd>
      </dl>

      {/* Not disabled while busy: that would flip a switch back until its answer came. */}
      <div class="space-y-4">
        <Toggle
          label={t("admin.ch_censor")}
          hint={t("admin.ch_censor_hint")}
          checked={props.channel.blocked}
          onChange={(on) => props.onCensor(on)}
        />
        <Toggle
          label={t("admin.ch_allow_code")}
          hint={t("admin.ch_code_hint")}
          checked={props.channel.allowcode}
          onChange={(on) => props.onCode(on)}
        />
      </div>

      <div class="border-t border-rim pt-4">
        <Show when={!props.channel.is_self} fallback={<p class="text-sm text-muted">{t("admin.ch_self_hint")}</p>}>
          <Button variant="danger" class="w-full" disabled={props.busy} onClick={() => props.onDelete()}>
            {t("admin.delete")}
          </Button>
        </Show>
      </div>
    </Sheet>
  );
}
