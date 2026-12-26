import { Show } from "solid-js";
import type { ChannelRole } from "../../api/api";
import type { ThemeId } from "@utsukta/spa-core/types/theme.types";
import { schemeLabel } from "@utsukta/spa-core/lib/scheme-label";
import { useI18n } from "@utsukta/spa-core/i18n";
import { appLabel, hubText } from "@utsukta/spa-core/lib/app-labels";
import { Card } from "@ui/Card";

export default function ReviewStep(props: {
  name: string;
  nickname: string;
  nickhub: string;
  role: string;
  roles: ChannelRole[];
  protocols: string[];
  integrations: string[];
  theme: string;
  colorScheme?: ThemeId;
}) {
  const { t } = useI18n();

  const roleLabel = () => hubText(`settings.channel_role_${props.role}`, props.roles.find((r) => r.value === props.role)?.label ?? props.role);
  const appNames = (names: string[]) => names.map((n) => appLabel(n, t)).join(", ");

  const Row = (p: { label: string; value: string }) => (
    <div class="flex items-center justify-between py-2 border-b border-rim last:border-0">
      <span class="text-xs text-muted">{p.label}</span>
      <span class="text-sm text-txt font-medium text-right">{p.value}</span>
    </div>
  );

  return (
    <div class="space-y-4">
      <p class="text-sm text-muted">{t("channel_create.review_desc")}</p>

      <Card class="px-3">
        <Row label={t("channel_create.name_label")} value={props.name} />
        <Row label={t("channel_create.nick_label")} value={`${props.nickname}${props.nickhub}`} />
        <Show when={props.role}>
          <Row label={t("channel_create.role_label")} value={roleLabel()} />
        </Show>
        <Row
          label={t("channel_create.protocols_review_label")}
          value={
            props.protocols.length > 0
              ? appNames(props.protocols)
              : t("channel_create.protocols_none")
          }
        />
        <Row
          label={t("channel_create.integrations_review_label")}
          value={
            props.integrations.length > 0
              ? appNames(props.integrations)
              : t("channel_create.integrations_none")
          }
        />
        <Show when={props.theme}>
          <Row label={t("settings.theme")} value={props.theme} />
        </Show>
        <Show when={props.colorScheme}>
          <Row label={t("channel_create.color_scheme_label")} value={schemeLabel(props.colorScheme ?? "")} />
        </Show>
      </Card>
    </div>
  );
}
