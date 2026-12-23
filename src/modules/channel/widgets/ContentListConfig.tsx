import type { WidgetConfigProps } from "@utsukta/spa-core/types/module.types";
import { useI18n } from "@utsukta/spa-core/i18n";
import ContentListForm from "@/shared/views/content-list/ContentListForm";

export default function ContentListConfig(props: WidgetConfigProps) {
  const { t } = useI18n();
  return <ContentListForm config={props.config} saveLabel={t("widgets.cfg_save")} onSave={(c) => props.onSave({ ...c })} />;
}
