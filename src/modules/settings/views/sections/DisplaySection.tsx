import { Show, For, createSignal, createEffect, untrack } from "solid-js";
import SubPageContent from "@/shared/views/SubPageContent";
import { fetchDisplaySettings, saveDisplaySettings } from "../../api/api";
import { useSectionForm } from "../../store/useSectionForm";
import { SaveBar } from "../../store/FormHelpers";
import { applyTypography, type FontSize, type FontFamily } from "@utsukta/spa-core/lib/typography";
import { useThreadMode, setThreadMode } from "@utsukta/spa-core/store/thread-mode";
import { useListBehavior, setListBehavior, type ListBehavior } from "@utsukta/spa-core/store/list-behavior";
import { scrollStylePref, setScrollStyle, type ScrollStyle } from "@utsukta/spa-core/store/scroll-style";
import { usePostHeight, setPostHeight } from "@utsukta/spa-core/store/post-height";
import { useCommentOrder, setCommentOrder, type CommentOrder } from "@utsukta/spa-core/store/comment-order";
import { defaultComposerMode, setDefaultComposerMode, defaultPostMode, setDefaultPostMode } from "@/shared/views/modal-host";
import { applyCornerRadius, type CornerRadius } from "@utsukta/spa-core/lib/corner-radius";
import { applyWidgetShell, widgetShell, WIDGET_SHELLS } from "@utsukta/spa-core/lib/widget-shell";
import { applyGlass } from "@utsukta/spa-core/lib/glass";
import { useBgUrl, useBgFit, setBgUrl, setBgFit } from "@utsukta/spa-core/lib/background";
import { setEmojiAsImages } from "@utsukta/spa-core/store/emoji-as-images";
import { setReplyMention } from "@utsukta/spa-core/store/reply-mention";
import PATTERN_PRESETS from "virtual:public-listing/patterns";
import BG_PRESETS from "virtual:public-listing/bg";
import {
  initTheme,
  useTheme,
  colorsFromAppliedTheme,
  withColorChange,
  resolvedColor,
  THEME_VARS,
  type DerivedColorKey,
} from "@utsukta/spa-core/lib/useTheme";
import { THEMES, type ThemeId } from "@utsukta/spa-core/types/theme.types";
import { schemeLabel } from "@utsukta/spa-core/lib/scheme-label";
import { withThemeTransition } from "@utsukta/spa-core/lib/theme-transition";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdFillCheck, MdFillEdit } from "solid-icons/md";
import { Button, IconButton } from "@ui/Button";
import { Field, Input, Select } from "@ui/Field";
import { Tabs } from "@ui/Tabs";
import { Modal, ModalPanel } from "@ui/Modal";
import { useWidgetLayout, saveWidgetLayout } from "@utsukta/spa-core/store/widget-layout";
import { toast } from "@utsukta/spa-core/store/toast";
import { Card } from "@ui/Card";
import { deepOf } from "@utsukta/spa-core/lib/deep";

/** The vars beyond base/txt/accent, shown in the "Advanced" disclosure. */
const ADVANCED_VARS = THEME_VARS.filter(
  (v) => !["base", "txt", "accent"].includes(v.key)
) as readonly { key: DerivedColorKey; css: string }[];

export default function DisplaySection() {
  const { t } = useI18n();
  const threadMode = useThreadMode();
  const listBehavior = useListBehavior();
  const scrollStyle = scrollStylePref();
  const postHeight = usePostHeight();
  const commentOrder = useCommentOrder();
  const composerMode = defaultComposerMode;
  const { customColors, updateCustomColors, switchTheme } = useTheme();

  const [previewSize, setPreviewSize] = createSignal<FontSize>("medium");
  const [previewFamily, setPreviewFamily] = createSignal<FontFamily>("system");
  const [previewScheme, setPreviewScheme] = createSignal<ThemeId>("light");
  const [cornerRadius, setCornerRadius] = createSignal<CornerRadius>(
    (localStorage.getItem("hz-corner-radius") as CornerRadius) ?? "default"
  );

  const { data, saving, handleSubmit } = useSectionForm({
    section: "display",
    fetcher: fetchDisplaySettings,
    saver: saveDisplaySettings,
    numericFields: [
      "update_interval", "itemspage", "post_height",
      "start_menu", "show_emoji_images", "reply_mention", "glass_ui",
    ],
    checkboxFields: ["start_menu", "show_emoji_images", "reply_mention"],
    reloadOn: (prev, next) => prev?.theme !== next.theme,
  });

  createEffect(() => deepOf(data()), (d) => {
    if (!d) return;
    setPreviewSize(d.font_size as FontSize);
    setPreviewFamily(d.font_family as FontFamily);
    applyTypography(d.font_size, d.font_family);
    setBgUrl(d.bg_url ?? "");
    setBgFit(d.bg_fit ?? "cover");
    if (d.color_scheme) {
      setPreviewScheme(d.color_scheme as ThemeId);
      initTheme(d.color_scheme as ThemeId, d.custom_theme_colors);
    }
    if (d.scroll_style) setScrollStyle(d.scroll_style as ScrollStyle);
    if (d.post_height !== undefined) setPostHeight(Number(d.post_height));
    if (d.comment_order) setCommentOrder(d.comment_order as CommentOrder);
    if (d.composer_mode) setDefaultComposerMode(d.composer_mode);
    if (d.post_mode) setDefaultPostMode(d.post_mode);
    if (d.thread_mode) setThreadMode(d.thread_mode === "threaded");
    if (d.corner_radius) {
      setCornerRadius(d.corner_radius as CornerRadius);
      applyCornerRadius(d.corner_radius as CornerRadius);
    }
    if (d.widget_shell) applyWidgetShell(d.widget_shell);
    applyGlass(d.glass_ui);
    setEmojiAsImages(!!d.show_emoji_images);
    setReplyMention(!!d.reply_mention);
  });

  return (
    <SubPageContent title={t("settings.title_display")} description={t("settings.desc_display")}>
			<Card class="p-5 space-y-4">
      <Show when={data()} fallback={<FormSkeleton />}>
        <form onSubmit={handleSubmit} class="space-y-6">

          {/* Hubzilla theme */}
          <Show when={data()!.themes.length > 0}>
            <Field label={t("settings.theme")} hint={t("settings.theme_hint")}>
              <Select class="w-full" name="theme">
                <For each={data()!.themes}>
                  {(th) => (
                    <option value={th} selected={th === data()!.theme}>
                      {th}
                    </option>
                  )}
                </For>
              </Select>
            </Field>
          </Show>

          {/* SPA color scheme */}
          {/* hz-setting-<key>: hook classes, so a theme that fixes one of these
              (an overlay theme with its own palette, font or frame) can hide it. */}
          <Field label={t("settings.color_scheme")} class="hz-setting-color-scheme">
            <div class="flex items-center gap-2">
              <Select class="flex-1 min-w-0" name="color_scheme" onChange={(e) => {
                  const scheme = e.currentTarget.value as ThemeId;
                  // A live preview of the value being picked, so it cross-fades
                  // like the picker does; initTheme's other caller (auth-store)
                  // is a load and stays instant.
                  withThemeTransition(() => {
                    setPreviewScheme(scheme);
                    initTheme(scheme);
                  });
                }}>
                <For each={THEMES.map(({ id }) => ({ id, label: schemeLabel(id) })).sort((a, b) => a.label.localeCompare(b.label))}>
                  {(th) => (
                    <option value={th.id} selected={th.id === previewScheme()}>
                      {th.label}
                    </option>
                  )}
                </For>
              </Select>
              <Show when={previewScheme() !== "custom"}>
                <IconButton label={t("settings.color_scheme_edit")} variant="outline" onClick={() => {
                    updateCustomColors(colorsFromAppliedTheme());
                    switchTheme("custom");
                    setPreviewScheme("custom");
                  }}>
                  <MdFillEdit class="w-4 h-4" />
                </IconButton>
              </Show>
            </div>
          </Field>

          {/* Custom theme color editor */}
          <Show when={previewScheme() === "custom"}>
            <div class="hz-setting-custom-colors rounded-xl border border-rim bg-elevated p-4 space-y-4">
              <p class="text-sm font-medium text-txt">{t("settings.custom_theme_colors")}</p>
              <p class="text-xs text-muted -mt-2">
                {t("settings.custom_theme_hint")}
              </p>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-6">
                <ColorSwatch
                  label={t("settings.color_bg")}
                  hint={t("settings.color_bg_hint")}
                  value={customColors().base}
                  onChange={(v) => updateCustomColors(withColorChange(customColors(), "base", v))}
                />
                <ColorSwatch
                  label={t("settings.color_txt")}
                  hint={t("settings.color_txt_hint")}
                  value={customColors().txt}
                  onChange={(v) => updateCustomColors(withColorChange(customColors(), "txt", v))}
                />
                <ColorSwatch
                  label={t("settings.color_accent")}
                  hint={t("settings.color_accent_hint")}
                  value={customColors().accent}
                  onChange={(v) => updateCustomColors(withColorChange(customColors(), "accent", v))}
                />
              </div>

              <label class="flex items-center gap-2 cursor-pointer w-fit">
                <input
                  type="checkbox"
                  checked={customColors().isDark}
                  onChange={(e) =>
                    updateCustomColors(
                      withColorChange(customColors(), "isDark", e.currentTarget.checked)
                    )
                  }
                  class="accent-accent cursor-pointer"
                />
                <span class="text-sm text-txt">{t("settings.dark_mode")}</span>
              </label>

              <details class="pt-1 border-t border-rim">
                <summary class="text-xs text-muted cursor-pointer py-1 hover:text-txt">
                  {t("settings.custom_theme_advanced")}
                </summary>
                <p class="text-xs text-muted mt-1 mb-3">
                  {t("settings.custom_theme_derived")}
                </p>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <For each={ADVANCED_VARS}>
                    {(v) => {
                      const override = () =>
                        customColors()[v.key as DerivedColorKey] as string | undefined;
                      return (
                        <ColorSwatch
                          label={t(`settings.color_${v.key}` as any)}
                          hint=""
                          value={override() ?? resolvedColor(v.css)}
                          onChange={(nv) =>
                            updateCustomColors(withColorChange(customColors(), v.key, nv))
                          }
                          onReset={
                            override()
                              ? () =>
                                  updateCustomColors(
                                    withColorChange(customColors(), v.key, undefined)
                                  )
                              : undefined
                          }
                          resetLabel={t("settings.custom_theme_reset")}
                        />
                      );
                    }}
                  </For>
                </div>
              </details>
            </div>
          </Show>

          {/* Items per page */}
          <Field
            label={t("settings.items_per_page")}
            hint={t("settings.items_per_page_hint")}
          >
            <Input class="w-24" type="number" name="itemspage" min="1" max="30" value={data()!.itemspage} />
          </Field>

          {/* Update interval */}
          <Field
            label={t("settings.stream_refresh")}
            hint={t("settings.stream_refresh_hint")}
          >
            <Input
              class="w-24"
              type="number"
              name="update_interval"
              min="10"
              max="3600"
              value={data()!.update_interval}
            />
          </Field>

          {/* Typography */}
          <Field label={t("settings.font_size")}>
            <div class="flex gap-3">
              <For each={[
                { value: "small",  labelKey: "settings.font_size_small"  },
                { value: "medium", labelKey: "settings.font_size_medium" },
                { value: "large",  labelKey: "settings.font_size_large"  },
                { value: "xl",     labelKey: "settings.font_size_xl"     },
              ] as const}>
                {(size) => (
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="font_size"
                      value={size.value}
                      checked={previewSize() === size.value}
                      onChange={() => {
                        setPreviewSize(size.value as FontSize);
                        applyTypography(size.value, previewFamily());
                      }}
                      class="accent-accent cursor-pointer"
                    />
                    <span class="text-sm text-txt">{t(size.labelKey)}</span>
                  </label>
                )}
              </For>
            </div>
          </Field>

          <Field label={t("settings.font_family")} class="hz-setting-font-family">
            <Select class="w-full" name="font_family" onChange={(e) => {
                const fam = e.currentTarget.value as FontFamily;
                setPreviewFamily(fam);
                applyTypography(previewSize(), fam);
              }}>
              <optgroup label={t("settings.font_group_standard")}>
                <option value="system"    selected={previewFamily() === "system"}>{t("settings.font_system")}</option>
                <option value="serif"     selected={previewFamily() === "serif"}>{t("settings.font_serif")} — Georgia</option>
                <option value="monospace" selected={previewFamily() === "monospace"}>{t("settings.font_monospace")}</option>
              </optgroup>
              <optgroup label={t("settings.font_group_clean")}>
                <option value="inter"        selected={previewFamily() === "inter"}>Inter — {t("settings.font_inter")}</option>
                <option value="nunito"       selected={previewFamily() === "nunito"}>Nunito — {t("settings.font_nunito")}</option>
                <option value="saira"        selected={previewFamily() === "saira"}>Saira — {t("settings.font_saira")}</option>
                <option value="share-tech"   selected={previewFamily() === "share-tech"}>Share Tech — {t("settings.font_share_tech")}</option>
                <option value="josefin-sans" selected={previewFamily() === "josefin-sans"}>Josefin Sans — {t("settings.font_josefin_sans")}</option>
              </optgroup>
              <optgroup label={t("settings.font_group_editorial")}>
                <option value="playfair"          selected={previewFamily() === "playfair"}>Playfair Display — {t("settings.font_playfair")}</option>
                <option value="libre-baskerville" selected={previewFamily() === "libre-baskerville"}>Libre Baskerville — {t("settings.font_libre_baskerville")}</option>
                <option value="literata"          selected={previewFamily() === "literata"}>Literata — {t("settings.font_literata")}</option>
              </optgroup>
              <optgroup label={t("settings.font_group_retro")}>
                <option value="space-mono"      selected={previewFamily() === "space-mono"}>Space Mono — {t("settings.font_space_mono")}</option>
                <option value="iosevka"         selected={previewFamily() === "iosevka"}>Iosevka — {t("settings.font_iosevka")}</option>
                <option value="righteous"       selected={previewFamily() === "righteous"}>Righteous — {t("settings.font_righteous")}</option>
                <option value="jetbrains-mono"  selected={previewFamily() === "jetbrains-mono"}>JetBrains Mono — {t("settings.font_jetbrains_mono")}</option>
                <option value="special-elite"   selected={previewFamily() === "special-elite"}>Special Elite — {t("settings.font_special_elite")}</option>
              </optgroup>
              <optgroup label={t("settings.font_group_rounded")}>
                <option value="comfortaa" selected={previewFamily() === "comfortaa"}>Comfortaa — {t("settings.font_comfortaa")}</option>
              </optgroup>
              <optgroup label={t("settings.font_group_display")}>
                <option value="playwrite-england" selected={previewFamily() === "playwrite-england"}>Playwrite England Joined — {t("settings.font_playwrite_england")}</option>
              </optgroup>
              <optgroup label={t("settings.font_group_fun")}>
                <option value="comic"     selected={previewFamily() === "comic"}>Comic Neue — {t("settings.font_comic")}</option>
              </optgroup>
              <optgroup label={t("settings.font_group_accessibility")}>
                <option value="opendyslexic" selected={previewFamily() === "opendyslexic"}>OpenDyslexic — {t("settings.font_opendyslexic")}</option>
                <option value="atkinson-hyperlegible" selected={previewFamily() === "atkinson-hyperlegible"}>Atkinson Hyperlegible — {t("settings.font_atkinson")}</option>
              </optgroup>
            </Select>
          </Field>


          {/* Widget frame (@ui/WidgetShell) — previews live, saved with the form */}
          <Field label={t("settings.widget_shell")} hint={t("settings.widget_shell_hint")} class="hz-setting-widget-shell">
            <Select class="w-full" name="widget_shell" onChange={(e) => applyWidgetShell(e.currentTarget.value)}>
              <For each={WIDGET_SHELLS}>
                {(id) => <option value={id} selected={id === widgetShell()}>{t(`settings.widget_shell_${id}`)}</option>}
              </For>
            </Select>
          </Field>

          {/* Surfaces (lib/glass.ts): 0 solid, 2 see-through, 1 frosted — previews live, saved with the form */}
          <Field label={t("settings.glass_ui")} hint={t("settings.glass_ui_hint")} class="hz-setting-glass-ui">
            <div class="flex flex-wrap gap-x-4 gap-y-1">
              {([["0", "solid"], ["2", "tint"], ["1", "frosted"]] as const).map(([value, key]) => (
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="glass_ui"
                    value={value}
                    checked={String(data()!.glass_ui ?? 0) === value}
                    onChange={() => applyGlass(value)}
                    class="accent-accent cursor-pointer"
                  />
                  <span class="text-sm text-txt">{t(`settings.glass_ui_${key}`)}</span>
                </label>
              ))}
            </div>
          </Field>

          {/* Corner roundness */}
          <Field label={t("settings.corner_radius")} hint={t("settings.corner_radius_hint")} class="hz-setting-corner-radius">
            <input type="hidden" name="corner_radius" value={cornerRadius()} />
            <div class="flex gap-2 flex-wrap">
              <For each={[
                { value: "none",    labelKey: "settings.corner_radius_none"    },
                { value: "sm",      labelKey: "settings.corner_radius_sm"      },
                { value: "default", labelKey: "settings.corner_radius_default" },
                { value: "lg",      labelKey: "settings.corner_radius_lg"      },
                { value: "xl",      labelKey: "settings.corner_radius_xl"      },
              ] as const}>
                {(opt) => {
                  const previewRadius: Record<string, string> = {
                    none: "0px", sm: "4px", default: "8px", lg: "12px", xl: "18px",
                  };
                  const selected = () => cornerRadius() === opt.value;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setCornerRadius(opt.value as CornerRadius);
                        applyCornerRadius(opt.value as CornerRadius);
                      }}
                      class={`flex flex-col items-center gap-1.5 px-3 py-2 border rounded-lg
                        transition-colors cursor-pointer text-xs
                        ${selected()
                          ? "border-accent bg-accent/10 text-accent"
                          : "border-rim bg-surface text-muted hover:border-rim-strong hover:text-txt"
                        }`}
                    >
                      <span
                        class="w-8 h-8 border-2 bg-elevated shrink-0"
                        style={{
                          "border-color": selected() ? "var(--color-accent)" : "var(--color-rim-strong)",
                          "border-radius": previewRadius[opt.value],
                        }}
                      />
                      <span>{t(opt.labelKey)}</span>
                    </button>
                  );
                }}
              </For>
            </div>
          </Field>

          {/* List view behavior */}
          <Field label={t("settings.list_view_behavior")} hint={t("settings.list_view_behavior_hint")}>
            <div class="flex gap-4">
              {(["list", "inbox"] as const).map((mode) => (
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="list_behavior"
                    value={mode}
                    checked={listBehavior() === mode}
                    onChange={() => setListBehavior(mode as ListBehavior)}
                    class="accent-accent cursor-pointer"
                  />
                  <span class="text-sm text-txt">
                    {mode === "list" ? t("settings.list_view_behavior_list") : t("settings.list_view_behavior_inbox")}
                  </span>
                </label>
              ))}
            </div>
          </Field>

          {/* Comment view mode */}
          <Field label={t("settings.comment_view")} hint={t("settings.comment_view_hint")}>
            <div class="flex gap-4">
              {(["threaded", "flat"] as const).map((mode) => (
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="thread_mode"
                    value={mode}
                    checked={threadMode() === (mode === "threaded")}
                    onChange={() => setThreadMode(mode === "threaded")}
                    class="accent-accent cursor-pointer"
                  />
                  <span class="text-sm text-txt">{t(`post.${mode}`)}</span>
                </label>
              ))}
            </div>
          </Field>

          {/* Comment order */}
          <Field label={t("settings.comment_order")} hint={t("settings.comment_order_hint")}>
            <div class="flex gap-4">
              {(["oldest_first", "newest_first"] as const).map((mode) => (
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="comment_order"
                    value={mode}
                    checked={commentOrder() === mode}
                    onChange={() => setCommentOrder(mode)}
                    class="accent-accent cursor-pointer"
                  />
                  <span class="text-sm text-txt">
                    {mode === "oldest_first" ? t("settings.comment_order_oldest") : t("settings.comment_order_newest")}
                  </span>
                </label>
              ))}
            </div>
          </Field>

          {/* Composer window */}
          <Field label={t("settings.composer_mode")} hint={t("settings.composer_mode_hint")}>
            <div class="flex flex-wrap gap-4">
              {(["modal", "dock", "page"] as const).map((mode) => (
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="composer_mode"
                    value={mode}
                    checked={composerMode() === mode}
                    onChange={() => setDefaultComposerMode(mode)}
                    class="accent-accent cursor-pointer"
                  />
                  <span class="text-sm text-txt">{t(`settings.composer_mode_${mode}`)}</span>
                </label>
              ))}
            </div>
          </Field>

          {/* Opened-post window — same three modes, own default */}
          <Field label={t("settings.post_mode")} hint={t("settings.post_mode_hint")}>
            <div class="flex flex-wrap gap-4">
              {(["modal", "dock", "page"] as const).map((mode) => (
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="post_mode"
                    value={mode}
                    checked={defaultPostMode() === mode}
                    onChange={() => setDefaultPostMode(mode)}
                    class="accent-accent cursor-pointer"
                  />
                  <span class="text-sm text-txt">{t(`settings.composer_mode_${mode}`)}</span>
                </label>
              ))}
            </div>
          </Field>

          {/* Post height */}
          <Field label={t("settings.post_height")} hint={t("settings.post_height_hint")}>
            <Input
              class="w-32"
              type="number"
              name="post_height"
              min="0"
              max="5000"
              step="10"
              value={postHeight()}
              onChange={(e) => setPostHeight(e.currentTarget.valueAsNumber)}
            />
          </Field>

          {/* Scroll style */}
          <Field label={t("settings.scroll_style")} hint={t("settings.scroll_style_hint")}>
            <div class="flex gap-4">
              {(["endless", "load_more"] as const).map((mode) => (
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="scroll_style"
                    value={mode}
                    checked={scrollStyle() === mode}
                    onChange={() => setScrollStyle(mode)}
                    class="accent-accent cursor-pointer"
                  />
                  <span class="text-sm text-txt">
                    {mode === "endless" ? t("settings.scroll_style_endless") : t("settings.scroll_style_load_more")}
                  </span>
                </label>
              ))}
            </div>
          </Field>

          {/* Show emoji as images */}
          <div>
            <label class="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                name="show_emoji_images"
                value="1"
                checked={!!data()!.show_emoji_images}
                class="h-4 w-4 rounded border-rim accent-accent"
              />
              <span class="text-sm text-txt">{t("settings.show_emoji_images")}</span>
            </label>
            <p class="text-xs text-muted mt-1 ml-7">{t("settings.show_emoji_images_hint")}</p>
          </div>

          {/* Prefill @author when replying (core's doreply()) */}
          <div>
            <label class="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                name="reply_mention"
                value="1"
                checked={!!data()!.reply_mention}
                class="h-4 w-4 rounded border-rim accent-accent"
              />
              <span class="text-sm text-txt">{t("settings.reply_mention")}</span>
            </label>
            <p class="text-xs text-muted mt-1 ml-7">{t("settings.reply_mention_hint")}</p>
          </div>

          {/* Background picker */}
          <BackgroundPicker />

          <ResetWidgetLayout />

          <SaveBar saving={saving()} />

        </form>
      </Show>
			</Card>
    </SubPageContent>
  );
}

// ── Widget layout reset ───────────────────────────────────────────────────────

function ResetWidgetLayout() {
  const { t } = useI18n();
  const layout = useWidgetLayout();
  const [busy, setBusy] = createSignal(false);
  const [confirming, setConfirming] = createSignal(false);

  const reset = async () => {
    setBusy(true);
    const ok = await saveWidgetLayout(null);
    setBusy(false);
    setConfirming(false);
    if (ok) toast.success(String(t("settings.widget_layout_reset_done")));
    else toast.error(String(t("settings.widget_layout_reset_error")));
  };

  return (
    <>
      <Field label={t("settings.widget_layout")} hint={t("settings.widget_layout_hint")}>
        <div>
          <Button type="button" variant="ghost" size="sm" disabled={!layout() || busy()} onClick={() => setConfirming(true)}>
            {t("settings.widget_layout_reset")}
          </Button>
        </div>
      </Field>
      <Show when={confirming()}>
        <Modal onClose={() => setConfirming(false)}>
          <ModalPanel
            size="sm"
            title={t("settings.widget_layout_reset")}
            description={t("settings.widget_layout_reset_confirm")}
            onClose={() => setConfirming(false)}
            footer={
              <>
                <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                  {t("settings.cancel")}
                </Button>
                <Button type="button" variant="danger" size="sm" disabled={busy()} onClick={reset}>
                  {t("settings.widget_layout_reset")}
                </Button>
              </>
            }
          />
        </Modal>
      </Show>
    </>
  );
}

// ── Background picker ─────────────────────────────────────────────────────────

type BgKind = "pattern" | "background";

const _BASE = import.meta.env.BASE_URL;
const PATTERN_FOLDER = `${_BASE}patterns/`;
const BG_FOLDER = `${_BASE}bg/`;
// Presets are stored with the theme's asset path baked in; one picked under
// another Utsukta theme points at that theme's folder. Map it onto ours, or
// it lands in the type="url" custom field, which refuses a relative path.
const rebasePreset = (url: string) =>
  url.replace(/^\/view\/theme\/[^/]+\/assets\/(patterns|bg)\//, `${_BASE}$1/`);


function BackgroundPicker() {
  const { t } = useI18n();
  const rawBgUrl = useBgUrl();
  const bgUrl = () => rebasePreset(rawBgUrl());
  const bgFit = useBgFit();

  // Seeds; the effect below follows later changes.
  const [kind, setKind] = createSignal<BgKind>(untrack(() =>
    bgUrl().startsWith(PATTERN_FOLDER) || bgFit() === "tile" ? "pattern" : "background"
  ));
  const [customUrlVal, setCustomUrlVal] = createSignal(untrack(() =>
    bgUrl() && !bgUrl().startsWith(PATTERN_FOLDER) && !bgUrl().startsWith(BG_FOLDER) ? bgUrl() : ""
  ));

  createEffect(bgUrl, (url) => {
    if (url.startsWith(PATTERN_FOLDER)) setKind("pattern");
    else if (url.startsWith(BG_FOLDER)) setKind("background");
    else if (url) setCustomUrlVal(url);
    else setCustomUrlVal("");
  });

  const presets = () => kind() === "pattern" ? PATTERN_PRESETS : BG_PRESETS;
  const folder = () => kind() === "pattern" ? PATTERN_FOLDER : BG_FOLDER;

  function switchKind(k: BgKind) {
    setKind(k);
    setBgFit(k === "pattern" ? "tile" : "cover");
    const url = bgUrl();
    if ((k === "pattern" && url.startsWith(BG_FOLDER)) || (k === "background" && url.startsWith(PATTERN_FOLDER))) {
      setBgUrl("");
    }
  }

  function selectPreset(name: string) {
    setBgUrl(folder() + name);
    setBgFit(kind() === "pattern" ? "tile" : "cover");
    setCustomUrlVal("");
  }

  function applyCustomUrl(url: string) {
    const trimmed = url.trim();
    setBgUrl(trimmed);
    if (!trimmed) setCustomUrlVal("");
  }

  return (
    <Field label={t("settings.bg_image_url")} hint={t("settings.bg_image_url_hint")}>
      <input type="hidden" name="bg_url" value={bgUrl()} />
      <input type="hidden" name="bg_fit" value={bgFit()} />
      <div class="space-y-3">
        <Tabs
          label={t("settings.bg_image_url")}
          value={kind()}
          onChange={switchKind}
          items={[
            { value: "background" as BgKind, label: t("settings.bg_tab_background") },
            { value: "pattern" as BgKind, label: t("settings.bg_tab_pattern") },
          ]}
        />

        {/* Preset grid */}
        <div class="grid grid-cols-6 sm:grid-cols-8 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
          <For each={presets()}>
            {(name) => {
              // Accessor: a name in both the pattern and background sets keeps its button.
              const url = () => folder() + name;
              const selected = () => bgUrl() === url();
              const label = name.replace(/\.[^.]+$/, "").replace(/-/g, " ");
              return (
                <button
                  type="button"
                  onClick={() => selectPreset(name)}
                  title={label}
                  class={`relative aspect-square rounded-md overflow-hidden border-2 transition-all focus:outline-none
                    ${selected() ? "border-accent" : "border-rim hover:border-accent/60"}`}
                  style={{
                    "background-image": `url(${url()})`,
                    "background-size": kind() === "pattern" ? "auto" : "cover",
                    "background-repeat": kind() === "pattern" ? "repeat" : "no-repeat",
                    "background-position": "center",
                  }}
                >
                  <Show when={selected()}>
                    <div class="absolute inset-0 bg-accent/20 flex items-center justify-center">
                      <div class="w-5 h-5 rounded-full bg-accent text-accent-fg flex items-center justify-center"><MdFillCheck class="w-3 h-3" /></div>
                    </div>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>

        {/* Custom URL */}
        <div class="flex items-center gap-2">
          <span class="text-xs text-muted shrink-0">{t("settings.bg_custom_url")}</span>
          <Input
            class="flex-1"
            type="url"
            placeholder="https://example.com/image.jpg"
            value={customUrlVal()}
            onInput={(e) => setCustomUrlVal(e.currentTarget.value)}
            onBlur={(e) => applyCustomUrl(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Enter" && applyCustomUrl((e.currentTarget as HTMLInputElement).value)}
          />
        </div>

        {/* Clear */}
        <Show when={bgUrl()}>
          <Button variant="ghost" size="sm" onClick={() => { setBgUrl(""); setCustomUrlVal(""); }}>
            {t("settings.bg_clear")}
          </Button>
        </Show>
      </div>
    </Field>
  );
}

// ── Small helpers ─────────────────────────────────────────────────────────────


function ColorSwatch(props: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  onReset?: () => void;
  resetLabel?: string;
}) {
  return (
    <div class="space-y-2">
      <label class="block text-xs font-medium text-txt">
        {props.label}
        <Show when={props.onReset}>
          <button
            type="button"
            title={props.resetLabel}
            onClick={() => props.onReset?.()}
            class="ml-2 font-normal text-accent hover:underline"
          >
            {props.resetLabel}
          </button>
        </Show>
      </label>
      <div class="flex items-center gap-3">
        <input
          type="color"
          value={props.value}
          onInput={(e) => props.onChange(e.currentTarget.value)}
          class="w-9 h-9 shrink-0 aspect-square rounded-lg border border-rim bg-surface cursor-pointer p-0.5"
        />
        <Input
          size="sm"
          class="w-24 font-mono"
          type="text"
          value={props.value}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(v)) props.onChange(v);
            else e.currentTarget.value = props.value;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              const v = e.currentTarget.value.trim();
              if (/^#[0-9a-fA-F]{6}$/.test(v)) props.onChange(v);
              else e.currentTarget.value = props.value;
            }
          }}
          maxlength={7}
        />
      </div>
      <Show when={props.hint}>
        <p class="text-xs text-muted">{props.hint}</p>
      </Show>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div class="space-y-5 animate-pulse">
      {[...Array(4)].map(() => (
        <div class="space-y-2">
          <div class="h-3.5 w-32 rounded bg-elevated" />
          <div class="h-9 w-full max-w-xs rounded-lg bg-elevated" />
        </div>
      ))}
    </div>
  );
}
