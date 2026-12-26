// Articles app config, opened from the gear on its Integrations row: the
// privacy group whose members review contributors' articles alongside the
// owner (pconfig spa/article_reviewers, Api/ArticleReview.php).

import { For, createSignal } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { fetchGroups } from "@/modules/directory/groups/api";
import ConfigModal from "./ConfigModal";
import { Field, Select } from "@ui/Field";

async function saveReviewers(group: string): Promise<void> {
  const res = await apiFetch("/spa/settings/integrations", {
    method: "POST",
    body: JSON.stringify({ action: "article_reviewers", group }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j?.error?.message ?? translate("ui.err_save"));
  }
}

export default function ArticlesConfigModal(props: {
  reviewers: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [groups] = createQueryResource("privacy-groups", fetchGroups);
  const [group, setGroup] = createSignal(() => props.reviewers);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await saveReviewers(group());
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
      title={t("settings.articles_config")}
      description={t("settings.articles_config_desc")}
      saving={saving()}
      error={error()}
      onSave={handleSave}
      onClose={props.onClose}
    >
      <Field label={t("settings.articles_reviewers")} hint={t("settings.articles_reviewers_hint")}>
        <Select class="w-full" value={group()} onChange={(e) => setGroup(e.currentTarget.value)}>
          <option value="">{t("settings.articles_reviewers_none")}</option>
          <For each={groups.latest ?? []}>
            {(g) => <option value={g.hash} selected={g.hash === group()}>{g.name}</option>}
          </For>
        </Select>
      </Field>
    </ConfigModal>
  );
}
