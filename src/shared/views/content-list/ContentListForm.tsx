// The one settings form: the widget's edit mode and the Insert picker.
import { For, createSignal, untrack } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { currentNick } from "@utsukta/spa-core/store/auth-store";
import { Button } from "@ui/Button";
import { Chip } from "@ui/Chip";
import { Field, Input, Select } from "@ui/Field";
import { fetchListNames } from "./api";
import { LIST_LOOKS, LIST_ORDERS, LIST_TYPES, listConfig, type ListConfig, type ListType } from "./config";

export default function ContentListForm(props: { config: Record<string, unknown>; saveLabel: string; onSave: (c: ListConfig) => void }) {
  const { t } = useI18n();
  const [c, setC] = createSignal(untrack(() => listConfig(props.config))); // seed
  const set = (p: Partial<ListConfig>) => setC((v) => ({ ...v, ...p }));
  const [names] = createQueryResource("content-list-names", () => currentNick() || null, fetchListNames);
  // The last one stays on: a list of nothing isn't a list.
  const toggle = (k: ListType) => setC((v) => {
    const types = LIST_TYPES.filter((x) => (x === k ? !v.types.includes(x) : v.types.includes(x)));
    return types.length ? { ...v, types, order: v.order === "upcoming" && types.join() !== "event" ? "new" : v.order } : v;
  });
  const orders = () => LIST_ORDERS.filter((o) => o !== "upcoming" || c().types.join() === "event");

  return (
    <div class="flex flex-col gap-3">
      <Field size="sm" label={t("widgets.cfg_title")}>
        <Input size="sm" class="w-full" value={c().title} onInput={(e) => set({ title: e.currentTarget.value })} />
      </Field>
      <div role="group" aria-label={t("widgets.list_show")}>
        <p class="text-xs text-muted mb-1">{t("widgets.list_show")}</p>
        <div class="flex flex-wrap gap-1.5">
          <For each={LIST_TYPES}>
            {(k) => <Chip size="sm" selected={c().types.includes(k)} onClick={() => toggle(k)}>{t(`graph.type_${k}`)}</Chip>}
          </For>
        </div>
      </div>
      <Field size="sm" label={t("widgets.list_topic")} hint={t("widgets.list_topic_hint")}>
        <Input size="sm" class="w-full" list="hz-list-names" value={c().topic} onInput={(e) => set({ topic: e.currentTarget.value })} />
      </Field>
      <datalist id="hz-list-names"><For each={names() ?? []}>{(n) => <option value={n} />}</For></datalist>
      <div class="grid grid-cols-2 gap-3">
        <Field size="sm" label={t("widgets.list_order")}>
          <Select size="sm" class="w-full" value={c().order} onChange={(e) => set({ order: e.currentTarget.value as ListConfig["order"] })}>
            <For each={orders()}>{(o) => <option value={o} selected={o === c().order}>{t(`widgets.list_order_${o}`)}</option>}</For>
          </Select>
        </Field>
        <Field size="sm" label={t("graph.topics_count")}>
          <Select size="sm" class="w-full" value={String(c().count)} onChange={(e) => set({ count: Number(e.currentTarget.value) })}>
            <For each={[3, 5, 10, 20]}>{(n) => <option value={String(n)} selected={n === c().count}>{n}</option>}</For>
          </Select>
        </Field>
      </div>
      <div role="group" aria-label={t("widgets.widget_style")} class="flex flex-wrap gap-1.5">
        <For each={LIST_LOOKS}>
          {(l) => <Button variant="ghost" size="sm" pressed={c().look === l} onClick={() => set({ look: l })}>{t(`widgets.list_look_${l}`)}</Button>}
        </For>
      </div>
      <Button size="sm" class="self-end" onClick={() => props.onSave(listConfig({ ...c() }))}>{props.saveLabel}</Button>
    </div>
  );
}

/** What a list without a title of its own is called. */
export function useListTitle() {
  const { t } = useI18n();
  return (c: ListConfig) => c.title || c.topic || (c.types.length === 1 ? t(`graph.type_${c.types[0]}`) : t("widgets.list_latest"));
}
