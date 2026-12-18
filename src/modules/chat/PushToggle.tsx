// src/modules/chat/PushToggle.tsx
// The bell on a room row: Web Push for new messages while you're not in the
// room (ChatFed delivers it, for rooms here and on other hubs). `set` resolves
// false when the browser can't or won't push.
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import { MdOutlineNotifications_active, MdOutlineNotifications_off } from "solid-icons/md";
import { Button } from "@ui/Button";
import { MenuItem } from "@ui/Menu";

export default function PushToggle(props: { on: boolean; set: (on: boolean) => Promise<boolean> }) {
  const { t } = useI18n();
  const label = () => t(props.on ? "chat.remote_push_on" : "chat.remote_push_off") as string;
  return (
    <Button
      variant="ghost"
      size="sm"
      pressed={props.on}
      class="shrink-0"
      onClick={async () => {
        if (!(await props.set(!props.on))) toast.error(t("chat.remote_push_failed"));
      }}
      title={label()}
      aria-label={label()}
    >
      {props.on
        ? <MdOutlineNotifications_active class="w-3.5 h-3.5" />
        : <MdOutlineNotifications_off class="w-3.5 h-3.5" />}
    </Button>
  );
}

/** The same switch as a row menu's item (Messenger's room rows). */
export function PushMenuItem(props: { on: boolean; set: (on: boolean) => Promise<boolean> }) {
  const { t } = useI18n();
  return (
    <MenuItem
      icon={props.on ? <MdOutlineNotifications_off class="w-4 h-4" /> : <MdOutlineNotifications_active class="w-4 h-4" />}
      onClick={async () => {
        if (!(await props.set(!props.on))) toast.error(t("chat.remote_push_failed"));
      }}
    >
      {t(props.on ? "chat.push_turn_off" : "chat.push_turn_on")}
    </MenuItem>
  );
}
