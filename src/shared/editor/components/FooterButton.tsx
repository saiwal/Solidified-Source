/**
 * FooterButton.tsx
 * The post composer's footer: on or off for this post, its text, and "save as
 * default". The server adds it as [footer]…[/footer] (Item.php createPost());
 * the default is pconfig spa/post_footer, also in Settings → Channel.
 */
import { Show, createSignal, type Component } from "solid-js";
import { MdOutlineShort_text } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { queryClient } from "@utsukta/spa-core/lib/query-client";
import { postFooter, setPostFooter } from "@utsukta/spa-core/store/auth-store";
import { toast } from "@utsukta/spa-core/store/toast";
import { saveChannelSettings } from "@/modules/settings/api/api";
import { Button } from "@ui/Button";
import { Textarea } from "@ui/Field";
import { Toggle } from "@ui/Toggle";
import { PopoverButton } from "./buttons";

const FooterButton: Component<{
  on: boolean;
  onToggle: (v: boolean) => void;
  text: string;
  onText: (v: string) => void;
}> = (props) => {
  const { t } = useI18n();
  const [open, setOpen] = createSignal(false);
  const [saving, setSaving] = createSignal(false);

  async function saveDefault() {
    const text = props.text.trim();
    setSaving(true);
    try {
      await saveChannelSettings({ post_footer: text });
      setPostFooter(text);
      void queryClient.invalidateQueries({ queryKey: ["settings", "channel"] });
      toast.success(t("ui.saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.err_save"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PopoverButton
      title={t("editor.footer_toggle")}
      open={open}
      setOpen={setOpen}
      active={props.on && !!props.text.trim()}
      icon={<MdOutlineShort_text class="w-3.5 h-3.5 shrink-0" />}
      anchorBar
    >
      <Toggle label={t("editor.footer_on")} checked={props.on} onChange={props.onToggle} class="pt-0!" />
      <Show when={props.on}>
        <div class="flex flex-col gap-2">
          <Textarea
            class="w-full"
            rows={3}
            aria-label={t("editor.footer_toggle")}
            placeholder={t("editor.footer_placeholder")}
            value={props.text}
            onInput={(e) => props.onText(e.currentTarget.value)}
          />
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs text-muted">{t("editor.footer_hint")}</span>
            <Button
              variant="ghost"
              size="sm"
              disabled={saving() || props.text.trim() === postFooter()}
              onClick={() => void saveDefault()}
            >
              {t("editor.footer_save")}
            </Button>
          </div>
        </div>
      </Show>
    </PopoverButton>
  );
};

export default FooterButton;
