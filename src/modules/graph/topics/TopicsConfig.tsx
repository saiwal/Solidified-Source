import { For, createSignal, untrack } from "solid-js";
import type { WidgetConfigProps } from "@utsukta/spa-core/types/module.types";
import { useI18n } from "@utsukta/spa-core/i18n";
import StyleConfigForm from "@/shared/stream/components/StyleConfigForm";
import { Select } from "@ui/Field";

export default function TopicsConfig(props: WidgetConfigProps) {
  const { t } = useI18n();
  const [count, setCount] = createSignal(untrack(() => String(props.config.count ?? 10))); // seed
  return (
    <div class="flex flex-col gap-2">
      <label class="text-xs text-muted">
        {t("graph.topics_count")}
        <Select size="sm" class="mt-1 w-full" value={count()} onChange={(e) => setCount(e.currentTarget.value)}>
          <For each={["5", "10", "20", "50"]}>{(n) => <option value={n} selected={n === count()}>{n}</option>}</For>
        </Select>
      </label>
      <StyleConfigForm config={props.config} fallback="list" rainbow
        onSave={(c) => props.onSave({ ...c, count: Number(count()) })}
        options={[{ value: "list", label: t("widgets.style_list") }, { value: "cloud", label: t("widgets.style_cloud") }]} />
    </div>
  );
}
