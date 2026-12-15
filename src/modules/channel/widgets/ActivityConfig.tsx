// Settings form for the activity widget: heatmap or bonsai view.

import { createSignal, untrack } from "solid-js";
import type { WidgetConfigProps } from "@utsukta/spa-core/types/module.types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Button } from "@ui/Button";
import { Select } from "@ui/Field";

export default function ActivityConfig(props: WidgetConfigProps) {
  const { t } = useI18n();
  // One-time seed from the saved config; the form owns the value after that.
  const [view, setView] = createSignal(untrack(() => (props.config.view === "bonsai" ? "bonsai" : "heatmap")));

  return (
    <div class="flex flex-col gap-2">
      <label class="text-xs text-muted">
        {t("widgets.activity_view")}
        <Select size="sm" class="mt-1 w-full" value={view()} onChange={(e) => setView(e.currentTarget.value)}>
          <option value="heatmap">{t("widgets.activity_view_heatmap")}</option>
          <option value="bonsai">{t("widgets.activity_view_bonsai")}</option>
        </Select>
      </label>
      <Button size="sm" class="self-end" onClick={() => props.onSave({ view: view() })}>
        {t("widgets.cfg_save")}
      </Button>
    </div>
  );
}
