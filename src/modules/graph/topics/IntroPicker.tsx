// The owner's choice of webpage to show on top of a topic.
import { For, createSignal, untrack } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { toast } from "@utsukta/spa-core/store/toast";
import { fetchWebpages } from "@/modules/webpages/api";
import { Button } from "@ui/Button";
import { Field, Select } from "@ui/Field";
import { Modal, ModalPanel } from "@ui/Modal";
import { setTopicIntro } from "./api";

export default function IntroPicker(props: { nick: string; name: string; current: number; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [pages] = createQueryResource("webpages-list", () => props.nick, fetchWebpages);
  const [iid, setIid] = createSignal(untrack(() => String(props.current))); // seed
  const [busy, setBusy] = createSignal(false);
  const save = async () => {
    const id = Number(iid());
    setBusy(true);
    try {
      await setTopicIntro(props.nick, props.name, id);
      props.onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.load_failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={props.onClose}>
      <ModalPanel size="sm" title={t("graph.topic_intro")} onClose={props.onClose}
        footer={<div class="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={props.onClose}>{t("ui.cancel_btn")}</Button>
          <Button size="sm" disabled={busy()} onClick={() => void save()}>{t("widgets.cfg_save")}</Button>
        </div>}>
        <div class="p-4">
          <Field label={t("graph.topic_intro_page")} hint={t("graph.topic_intro_hint")}>
            <Select value={iid()} onChange={(e) => setIid(e.currentTarget.value)}>
              <option value="0">{t("graph.topic_intro_none")}</option>
              <For each={pages() ?? []}>
                {(p) => <option value={String(p.iid)} selected={String(p.iid) === iid()}>{p.title || p.pagelink}</option>}
              </For>
            </Select>
          </Field>
        </div>
      </ModalPanel>
    </Modal>
  );
}
