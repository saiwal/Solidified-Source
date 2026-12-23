// "Content list": your own articles, cards, events… by a rule you set.
import { Show } from "solid-js";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { editingWidgets } from "@utsukta/spa-core/store/widget-layout";
import { MdOutlineList } from "solid-icons/md";
import { WidgetShell } from "@ui/WidgetShell";
import { useContentList } from "@/shared/views/content-list/api";
import { listConfig } from "@/shared/views/content-list/config";
import { useListTitle } from "@/shared/views/content-list/ContentListForm";
import ContentListItems from "@/shared/views/content-list/ContentListItems";

export default function ContentListWidget(props: WidgetProps) {
  const { t } = useI18n();
  const title = useListTitle();
  const config = () => listConfig(props.config ?? {});
  const [list] = useContentList(usePageNick(), config);
  return (
    <Show when={list()?.items.length || (list() && editingWidgets())}>
      <WidgetShell title={title(config())} icon={<MdOutlineList size={16} />}
        footer={list()!.more ? <a href={list()!.more!} class="text-xs text-accent-txt hover:underline">{t("widgets.list_all")}</a> : undefined}>
        <Show when={list()!.items.length} fallback={<p class="px-(--ws-px) py-3 text-xs text-muted">{t("widgets.list_empty")}</p>}>
          <div class={`px-(--ws-px) ${config().look === "tiles" ? "py-3" : "py-1"}`}>
            <ContentListItems items={list()!.items} look={config().look} />
          </div>
        </Show>
      </WidgetShell>
    </Show>
  );
}
