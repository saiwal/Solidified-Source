// The "?" sheet: every key live for you, grouped by where it works, with the
// labels Settings → Keyboard uses (the settings namespace, which KeyShortcuts
// loads before importing this). Lazy: most sessions never open it.
import { For } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { bindings, keyLabel, SCOPES } from "@utsukta/spa-core/lib/shortcuts";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { Modal, ModalPanel } from "@ui/Modal";
import { buttonClass } from "@ui/Button";

export default function ShortcutsSheet(props: { onClose: () => void }) {
  const { t } = useI18n();
  const auth = useAuth();
  const tk = (k: string) => t(k as Parameters<typeof t>[0]) as string;

  // Scopes in keymap order, each action once with all its keys.
  const groups = () => {
    const out = new Map<string, Map<string, string[]>>();
    for (const b of bindings()) {
      const acts = out.get(b.scope) ?? out.set(b.scope, new Map()).get(b.scope)!;
      acts.set(b.action, [...(acts.get(b.action) ?? []), b.key]);
    }
    return [...out].filter(([scope]) => SCOPES[scope]);
  };

  return (
    <Modal onClose={props.onClose} label={t("settings.keys_sheet_title")} class="z-[9999]">
      <ModalPanel
        size="xl"
        title={t("settings.keys_sheet_title")}
        onClose={props.onClose}
        footer={auth()?.isLocal ? (
          <a href="/settings/keyboard" class={buttonClass("ghost", "sm")} onClick={props.onClose}>
            {t("settings.keys_sheet_settings")}
          </a>
        ) : undefined}
      >
        {/* Scroll outside the columns: a height-capped multicol box adds
            columns sideways (clipped) instead of scrolling down. */}
        <div class="max-h-[65vh] overflow-y-auto px-5 py-4">
        <div class="columns-1 sm:columns-2 gap-8">
          <For each={groups()}>
            {([scope, acts]) => (
              <section class="mb-5 break-inside-avoid">
                <h3 class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{tk(`settings.keys_scope_${scope}`)}</h3>
                <dl class="space-y-1">
                  <For each={[...acts]}>
                    {([action, keys]) => (
                      <div class="flex items-baseline justify-between gap-3 text-sm">
                        <dt class="min-w-0 text-txt">{tk(`settings.key_${action.replace(/\./g, "_")}`)}</dt>
                        <dd class="flex shrink-0 gap-1">
                          <For each={keys}>
                            {(k) => <kbd class="rounded border border-rim bg-elevated text-txt px-1.5 py-0.5 font-mono text-xs">{keyLabel(k)}</kbd>}
                          </For>
                        </dd>
                      </div>
                    )}
                  </For>
                </dl>
              </section>
            )}
          </For>
        </div>
        </div>
      </ModalPanel>
    </Modal>
  );
}
