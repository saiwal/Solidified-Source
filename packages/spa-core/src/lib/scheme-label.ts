import { THEMES } from "../types/theme.types";
import { translate } from "../i18n";

// Schemes whose name is a description; the others keep their own name (Nord,
// Sakura, …). Not in theme.types.ts: the TUI's gen-themes.py parses that file.
const KEYS = {
  light: "ui.scheme_light",
  dark: "ui.scheme_dark",
  "high-contrast": "ui.scheme_high_contrast",
  "high-contrast-light": "ui.scheme_high_contrast_light",
  sketchy: "ui.scheme_sketchy",
  "sketchy-dark": "ui.scheme_sketchy_dark",
  custom: "ui.custom",
} as const;

/** A colour scheme's name in the app's language. */
export const schemeLabel = (id: string): string =>
  id in KEYS ? translate(KEYS[id as keyof typeof KEYS]) : (THEMES.find((th) => th.id === id)?.label ?? id);
