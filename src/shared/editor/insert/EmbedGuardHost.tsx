// "Seed swap list is only for Garden club" — the question guardEmbeds() asks.
import { For, Show } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Button } from "@ui/Button";
import { Modal, ModalPanel } from "@ui/Modal";
import { guardAsk, setGuardAsk, type RestrictedEmbed } from "./embedGuard";

export default function EmbedGuardHost() {
  const { t } = useI18n();
  const who = (e: RestrictedEmbed) => e.audience.scope === "custom"
    ? t("editor.guard_only_for", { names: e.audience.names.slice(0, 3).join(", ") + (e.audience.names.length > 3 ? "…" : "") })
    : t(`editor.guard_only_${e.audience.scope}`);
  return (
    <Show when={guardAsk()} keyed>
      {(a) => {
        const done = (v: "back" | "link" | "embed") => { setGuardAsk(null); a.answer(v); };
        return (
          <Modal onClose={() => done("back")} class="z-[90]">
            <ModalPanel
              size="sm"
              title={t(a.embeds.length ? "editor.guard_title" : "editor.guard_title_photos")}
              onClose={() => done("back")}
              footer={
                <div class="flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => done("back")}>{t("editor.guard_back")}</Button>
                  <Show when={a.embeds.length}>
                    <Button variant="ghost" size="sm" onClick={() => done("link")}>{t("editor.guard_link")}</Button>
                  </Show>
                  <Button size="sm" onClick={() => done("embed")}>
                    {t(a.embeds.length ? "editor.guard_embed" : "editor.guard_publish")}
                  </Button>
                </div>
              }
            >
              <div class="px-4 py-3 text-sm text-txt space-y-3 max-h-[60vh] overflow-y-auto">
                <Show when={a.embeds.length}>
                  <ul class="space-y-2">
                    <For each={a.embeds}>
                      {(e) => (
                        <li>
                          <span class="block font-medium break-words">{e.title}</span>
                          <span class="block text-xs text-muted break-words">{who(e)}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                  <p>{t("editor.guard_text")}</p>
                </Show>
                <Show when={a.photos}>
                  <p>{t(a.photos === 1 ? "editor.guard_photo" : "editor.guard_photos", { count: a.photos })}</p>
                </Show>
              </div>
            </ModalPanel>
          </Modal>
        );
      }}
    </Show>
  );
}
