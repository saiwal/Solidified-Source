import { Show } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { getModule } from "@utsukta/spa-core/module-registry";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { MdOutlinePower_settings_new } from "solid-icons/md";
import { buttonClass } from "@ui/Button";
import { EmptyState } from "@ui/EmptyState";

/** What a switched-off module's page shows (ModuleGuard, App.tsx). */
export default function ModuleOff(props: { moduleId: string }) {
  const { t } = useI18n();
  const viewerRole = useViewerRole();
  const name = () => {
    const label = getModule(props.moduleId)?.navItem?.label;
    return (typeof label === "function" ? label() : label) ?? props.moduleId;
  };

  return (
    <EmptyState
      class="min-h-[60vh] px-6"
      icon={<MdOutlinePower_settings_new />}
      action={
        <Show when={viewerRole() === "owner"}>
          <a href="/settings/integrations" class={buttonClass("primary", "sm")}>{t("ui.module_off_settings")}</a>
        </Show>
      }
    >
      {t(viewerRole() === "owner" ? "ui.module_off_own" : "ui.module_off", { name: name() })}
    </EmptyState>
  );
}
