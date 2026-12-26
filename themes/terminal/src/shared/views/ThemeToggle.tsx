// Terminal's colour-scheme control in the nav's utility row: the theme has
// four palettes (../../scheme-lock.ts), so the palette grid becomes a short
// menu of them, the current one checked.
import { For, Show } from "solid-js";
import { THEMES } from "@utsukta/spa-core/types/theme.types";
import { useTheme } from "@utsukta/spa-core/lib/useTheme";
import { useI18n } from "@utsukta/spa-core/i18n";
import { BiRegularPalette } from "solid-icons/bi";
import { MdOutlineCheck } from "solid-icons/md";
import { IconButton } from "@ui/Button";
import { Menu, MenuItem } from "@ui/Menu";
import { PHOSPHORS } from "../../scheme-lock";

export default function ThemeToggle() {
  const { t } = useI18n();
  const { theme, switchTheme } = useTheme();
  const name = (id: string) => THEMES.find((th) => th.id === id)?.label ?? id;

  return (
    <Menu
      label={t("ui.theme")}
      placement="bottom-end"
      class="w-48"
      trigger={(p) => (
        // hz-term-theme: the wide top bar prints this button as a word (index.css).
        <IconButton label={`${t("ui.theme")}: ${name(theme())}`} class="hz-term-theme" {...p}>
          <BiRegularPalette size={18} />
        </IconButton>
      )}
    >
      <For each={PHOSPHORS}>
        {(id) => (
          <MenuItem onClick={() => switchTheme(id)}>
            <span class="flex-1">{name(id)}</span>
            <Show when={theme() === id}><MdOutlineCheck size={14} /></Show>
          </MenuItem>
        )}
      </For>
    </Menu>
  );
}
