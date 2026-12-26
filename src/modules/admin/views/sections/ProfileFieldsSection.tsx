import { createSignal, createUniqueId, For, Show } from "solid-js";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import SubPageContent from "@/shared/views/SubPageContent";
import { Modal } from "@ui/Modal";
import {
  fetchAdminProfileFields,
  saveProfileFieldLayout,
  createProfileField,
  updateProfileField,
  deleteProfileField,
} from "../../api";
import type { ProfdefField } from "../../types";
import { Button } from "@ui/Button";
import PageActions from "@/shared/views/layout/PageActions";
import { MdOutlineAdd } from "solid-icons/md";
import { Field, Input, Select, Textarea } from "@ui/Field";
import { Card, CardHeader } from "@ui/Card";
import { useI18n } from "@utsukta/spa-core/i18n";

// "tags" is ours, not core's: stored as a plain comma-separated string like
// every other profext value, rendered as chips on the profile.
const FIELD_TYPES = ["text", "textarea", "checkbox", "select", "tags"] as const;

const EMPTY: Omit<ProfdefField, "id"> = {
  field_name: "",
  field_type: "text",
  field_desc: "",
  field_help: "",
  field_inputs: "",
};

export default function ProfileFieldsSection() {
  const { t } = useI18n();
  const [data, { refetch }] = createQueryResource("admin-profile-fields", fetchAdminProfileFields);
  const [basic, setBasic] = createSignal("");
  const [advanced, setAdvanced] = createSignal("");
  const [layoutSaving, setLayoutSaving] = createSignal(false);
  const [layoutSaved, setLayoutSaved] = createSignal(false);

  // Seed textareas when data loads
  let seeded = false;
  const seededData = () => {
    const d = data();
    if (d && !seeded) {
      seeded = true;
      setBasic(d.basic);
      setAdvanced(d.advanced);
    }
    return d;
  };

  async function onSaveLayout() {
    setLayoutSaving(true);
    try {
      await saveProfileFieldLayout(basic(), advanced());
      { setLayoutSaving(false); setLayoutSaved(true); }
      setTimeout(() => setLayoutSaved(false), 2000);
      refetch();
    } catch { setLayoutSaving(false); }
  }

  return (
    <SubPageContent
      title={t("admin.profile_fields_title")}
      description={t("admin.profile_fields_desc")}
      action={<CreateButton onCreated={refetch} />}
    >
      <Show when={seededData()} fallback={<Skeleton />}>
        {(d) => (
          <div class="space-y-6">
            {/* All available fields */}
						<Card class="p-5 space-y-4">
            <div class="rounded-lg border border-accent/30 bg-accent/5 p-3 space-y-1">
              <p class="text-xs font-semibold text-accent">{t("admin.pf_available")}</p>
              <p class="text-xs text-txt leading-relaxed">
                {d().all_available.join(", ")}
              </p>
            </div>
</Card>
            {/* Layout form */}
            <Card class="p-4 space-y-4">
              <div class="space-y-1">
                <Field label={t("admin.pf_basic")}>
                  <Textarea
                  class="w-full resize-y font-mono"
                  value={basic()}
                  onInput={(e) => setBasic(e.currentTarget.value)}
                  rows={3}
                  />
                </Field>
              </div>

              <div class="space-y-1">
                <Field label={t("admin.pf_advanced")} hint={t("admin.pf_advanced_hint")}>
                  <Textarea
                  class="w-full resize-y font-mono"
                  value={advanced()}
                  onInput={(e) => setAdvanced(e.currentTarget.value)}
                  rows={3}
                  />
                </Field>
              </div>

              <div class="flex items-center gap-3 justify-end">
                <Show when={layoutSaved()}>
                  <span class="text-xs text-success-txt">{t("admin.saved")}</span>
                </Show>
                <Button size="sm" onClick={onSaveLayout} disabled={layoutSaving()}>
                  {layoutSaving() ? t("admin.saving") : t("admin.save")}
                </Button>
              </div>
            </Card>
<Card class="p-5 space-y-4">
            {/* Custom fields */}
            <div class="space-y-2">
              <div class="space-y-0.5">
                <p class="text-sm font-semibold text-txt">{t("admin.pf_custom")}</p>
                <p class="text-xs text-muted">
                  {t("admin.pf_custom_hint")}
                </p>
              </div>
              <Show
                when={d().custom_fields.length > 0}
                fallback={<p class="text-sm text-muted py-2">{t("admin.no_profile_fields")}</p>}
              >
                <div class="rounded-lg border border-rim overflow-hidden">
                  <For each={d().custom_fields}>
                    {(field) => (
                      <CustomFieldRow field={field} onChanged={refetch} />
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Card>
						</div>

        )}
      </Show>
    </SubPageContent>
  );
}

// ── Create button in header ───────────────────────────────────────────────────

function CreateButton(props: { onCreated: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = createSignal(false);

  return (
    <>
      <PageActions actions={[{ label: t("admin.pf_create"), icon: MdOutlineAdd, onClick: () => setOpen(true), primary: true }]} />
      <Show when={open()}>
        <FieldModal
          title={t("admin.pf_new")}
          initial={EMPTY}
          onClose={() => setOpen(false)}
          onSave={async (f) => {
            await createProfileField(f);
            setOpen(false);
            props.onCreated();
          }}
        />
      </Show>
    </>
  );
}

// ── Custom field row ──────────────────────────────────────────────────────────

function CustomFieldRow(props: { field: ProfdefField; onChanged: () => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = createSignal(false);
  const [deleting, setDeleting] = createSignal(false);

  async function onDelete() {
    setDeleting(true);
    try {
      await deleteProfileField(props.field.id);
      props.onChanged();
    } catch { setDeleting(false); }
  }

  return (
    <>
      <div class="flex items-center gap-3 px-3 py-2.5 border-b border-rim last:border-0
                  hover:bg-elevated/50 transition-colors">
        <span class="text-sm font-mono text-txt w-32 shrink-0 truncate">{props.field.field_name}</span>
        <span class="text-sm text-muted flex-1 truncate">{props.field.field_desc || "—"}</span>
        <div class="flex items-center gap-2 shrink-0">
          <Button variant="danger" size="sm" onClick={onDelete} disabled={deleting()}>
            🗑 {t("admin.delete")}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            ✏
          </Button>
        </div>
      </div>

      <Show when={editing()}>
        <FieldModal
          title={t("admin.pf_edit")}
          initial={props.field}
          onClose={() => setEditing(false)}
          onSave={async (f) => {
            await updateProfileField(props.field.id, f);
            setEditing(false);
            props.onChanged();
          }}
        />
      </Show>
    </>
  );
}

// ── Shared create/edit modal ──────────────────────────────────────────────────

function FieldModal(props: {
  title: string;
  initial: Omit<ProfdefField, "id">;
  onClose: () => void;
  onSave: (f: Omit<ProfdefField, "id">) => Promise<void>;
}) {
  const { t } = useI18n();
  const titleId = createUniqueId();
  const [form, setForm] = createSignal({ ...props.initial });
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal("");

  const set = (k: keyof Omit<ProfdefField, "id">) => (v: string) =>
    setForm((p) => ({ ...p, [k]: v }));

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault();
    const f = form();
    if (!f.field_name.trim()) { setError(t("admin.pf_nickname_required")); return; }
    setSaving(true);
    setError("");
    try {
      await props.onSave(f);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("ui.err_save"));
      setSaving(false);
    }
  }

  return (
    <Modal onClose={props.onClose} labelledBy={titleId} class="z-50">
      <div class="w-full max-w-md rounded-xl border border-rim bg-base shadow-xl">
        <CardHeader class="flex items-center justify-between">
          <h3 id={titleId} class="text-sm font-semibold text-txt">{props.title}</h3>
          <button onClick={props.onClose} aria-label={t("layout.close")}
                    class="text-muted hover:text-txt text-lg leading-none">×</button>
        </CardHeader>

        <form onSubmit={onSubmit} class="p-4 space-y-4">
          <FormField label={t("admin.pf_nickname")} hint={t("admin.pf_nickname_hint")}>
            <Input
              class="w-full"
              type="text"
              value={form().field_name}
              onInput={(e) => set("field_name")(e.currentTarget.value)}
              placeholder={t("ui.example", { text: "my_custom_field" })}
            />
          </FormField>

          <FormField label={t("admin.pf_type")}>
            <Select
              class="w-full"
              value={form().field_type}
              onChange={(e) => set("field_type")(e.currentTarget.value)}
            >
              <For each={FIELD_TYPES}>
                {(t) => <option value={t}>{t}</option>}
              </For>
            </Select>
          </FormField>

          <FormField label={t("admin.pf_label")} hint={t("admin.pf_label_hint")}>
            <Input
              class="w-full"
              type="text"
              value={form().field_desc}
              onInput={(e) => set("field_desc")(e.currentTarget.value)}
            />
          </FormField>

          <Show when={form().field_type === "select"}>
            <FormField label={t("admin.pf_choices")} hint={t("admin.pf_choices_hint")}>
              <Textarea
                class="w-full"
                rows={4}
                value={form().field_inputs}
                onInput={(e) => set("field_inputs")(e.currentTarget.value)}
                placeholder={t("admin.pf_choices_ph")}
              />
            </FormField>
          </Show>

          <FormField label={t("admin.pf_help")} hint={t("admin.pf_help_hint")}>
            <Input
              class="w-full"
              type="text"
              value={form().field_help}
              onInput={(e) => set("field_help")(e.currentTarget.value)}
            />
          </FormField>

          <Show when={error()}>
            <p class="text-xs text-danger-txt">{error()}</p>
          </Show>

          <div class="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={props.onClose}>
              {t("ui.cancel_btn")}
            </Button>
            <Button size="sm" type="submit" disabled={saving()}>
              {saving() ? t("admin.saving") : t("admin.save")}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

function FormField(props: { label: string; hint?: string; children: any }) {
  return (
    <div class="space-y-1">
      <label class="text-sm font-medium text-txt">{props.label}</label>
      {props.children}
      <Show when={props.hint}>
        <p class="text-xs text-muted">{props.hint}</p>
      </Show>
    </div>
  );
}

function Skeleton() {
  return (
    <div class="space-y-4 animate-pulse">
      <div class="h-20 rounded-lg border border-rim bg-elevated/30" />
      <div class="h-32 rounded-lg border border-rim bg-elevated/30" />
      <div class="h-24 rounded-lg border border-rim bg-elevated/30" />
    </div>
  );
}
