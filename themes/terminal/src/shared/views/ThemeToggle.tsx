// Terminal's colour-scheme control in the nav's utility row: the theme has
// three palettes (../../scheme-lock.ts), so a palette grid becomes one button
// that cycles matrix → amber → white, labelled with the current one.
import { THEMES } from "@utsukta/spa-core/types/theme.types";
import { useTheme } from "@utsukta/spa-core/lib/useTheme";
import { useI18n } from "@utsukta/spa-core/i18n";
import { BiRegularPalette } from "solid-icons/bi";
import { IconButton } from "@ui/Button";
import { PHOSPHORS } from "../../scheme-lock";

export default function ThemeToggle() {
  const { t } = useI18n();
  const { theme, switchTheme } = useTheme();
  const idx = () => Math.max(0, PHOSPHORS.indexOf(theme() as (typeof PHOSPHORS)[number]));
  const label = () => `${t("ui.theme")}: ${THEMES.find((th) => th.id === PHOSPHORS[idx()])?.label}`;

  return (
    <IconButton label={label()} onClick={() => switchTheme(PHOSPHORS[(idx() + 1) % PHOSPHORS.length])}>
      <BiRegularPalette size={18} />
    </IconButton>
  );
}
