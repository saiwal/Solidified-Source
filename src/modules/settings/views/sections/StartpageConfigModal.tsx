// Startpage addon config, opened from the gear on its Integrations row. Writes
// channel.channel_startpage — the same column the addon's classic /startpage
// form writes, so either UI sees the other's value.

import { createSignal } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import ConfigModal from "./ConfigModal";
import { Field, Input } from "@ui/Field";

async function saveStartpage(page: string): Promise<void> {
  const res = await apiFetch("/spa/settings/integrations", {
    method: "POST",
    body: JSON.stringify({ action: "startpage", startpage: page }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j?.error?.message ?? translate("ui.err_save"));
  }
}

export default function StartpageConfigModal(props: {
  startpage: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [page, setPage] = createSignal(() => props.startpage);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await saveStartpage(page());
      props.onSaved();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ui.err_save"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ConfigModal
      title={t("settings.startpage_config")}
      description={t("settings.startpage_config_desc")}
      saving={saving()}
      error={error()}
      onSave={handleSave}
      onClose={props.onClose}
    >
      <Field label={t("settings.startpage_page")} hint={t("settings.startpage_page_hint")}>
        <Input
          class="w-full"
          value={page()}
          placeholder="hq"
          onInput={(e) => setPage(e.currentTarget.value)}
        />
      </Field>
    </ConfigModal>
  );
}
