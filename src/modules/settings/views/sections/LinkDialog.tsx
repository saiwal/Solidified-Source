import { For, Show, createSignal, untrack } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { MenuSummary } from "@utsukta/spa-core/lib/menus";
import { Field, Input, Select } from "@ui/Field";
import ConfigModal from "./ConfigModal";

export interface LinkFields {
  name: string;
  url: string;
}

export const menuUrl = (menu: MenuSummary) => `menu:${menu.name}`;

/** Adds or edits a link, for your own nav and for your visitors' tabs, or a menu among those. The hub checks the address. */
export default function LinkDialog(props: {
  /** The link to edit; none = a new one. */
  link?: LinkFields;
  /** Where a new link can go, the first one preselected. */
  places?: { value: string; label: string }[];
  /** Your webpage menus, to pick one of in place of an address; its url is "menu:<name>". */
  menus?: MenuSummary[];
  note: string;
  /** Throws what to tell the user. */
  onSave: (link: LinkFields, place: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  // One-time reads: the form is seeded once per opening.
  const [name, setName] = createSignal(untrack(() => props.link?.name ?? ""));
  // A menu that is gone can't stay picked.
  const [url, setUrl] = createSignal(untrack(() => {
    const saved = props.link?.url ?? "";
    return !props.menus || props.menus.some((m) => menuUrl(m) === saved) ? saved : "";
  }));
  // A menu brings a name for its tab, until you type one.
  const pickMenu = (picked: string) => {
    const nameOf = (u: string) => {
      const menu = props.menus?.find((m) => menuUrl(m) === u);
      return menu ? menu.desc || menu.name : "";
    };
    if (!name().trim() || name() === nameOf(url())) setName(nameOf(picked).slice(0, 60));
    setUrl(picked);
  };
  const [place, setPlace] = createSignal(untrack(() => props.places?.[0]?.value ?? ""));
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const incomplete = () => !name().trim() || !url().trim();

  async function save() {
    if (incomplete() || saving()) return;
    setSaving(true);
    setError(null);
    try {
      await props.onSave({ name: name().trim(), url: url().trim() }, place());
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ui.error_title"));
      setSaving(false);
    }
  }

  return (
    <ConfigModal
      title={props.menus
        ? props.link ? t("settings.menu_edit") : t("settings.menu_add")
        : props.link ? t("settings.link_edit") : t("settings.link_add")}
      description={props.note}
      saving={saving()}
      saveDisabled={incomplete()}
      error={error()}
      onSave={() => void save()}
      onClose={props.onClose}
    >
      <form class="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Show when={props.menus}>
          {(menus) => (
            <Show when={menus().length} fallback={<p class="text-sm text-muted">{t("widgets.cfg_no_menus")}</p>}>
              <Field label={t("widgets.cfg_menu")}>
                <Select class="w-full" autofocus value={url()} onChange={(e) => pickMenu(e.currentTarget.value)}>
                  <option value="">—</option>
                  <For each={menus()}>
                    {(m) => <option value={menuUrl(m)}>{m.desc ? `${m.desc} (${m.name})` : m.name}</option>}
                  </For>
                </Select>
              </Field>
            </Show>
          )}
        </Show>
        <Field label={t("settings.link_name")}>
          <Input class="w-full" autofocus={!props.menus} maxlength={60} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
        </Field>
        <Show when={!props.menus}>
          <Field label={t("settings.link_url")} hint={t("settings.link_url_hint")}>
            <Input
              class="w-full" inputmode="url" autocapitalize="off" spellcheck={false} maxlength={2000}
              placeholder="https://example.org" value={url()} onInput={(e) => setUrl(e.currentTarget.value)}
            />
          </Field>
        </Show>
        <Show when={!props.link && props.places}>
          {(places) => (
            <Field label={t("settings.link_place")}>
              <Select class="w-full" value={place()} onChange={(e) => setPlace(e.currentTarget.value)}>
                <For each={places()}>{(p) => <option value={p.value}>{p.label}</option>}</For>
              </Select>
            </Field>
          )}
        </Show>
        {/* Enter in a field sends a form only if it has a submit button. */}
        <input type="submit" hidden />
      </form>
    </ConfigModal>
  );
}
