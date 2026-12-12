import { Show } from "solid-js";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeToggle from "./ThemeToggle";
import HelpTrigger from "./HelpTrigger";
import { BiRegularInfoCircle, BiRegularRss } from "solid-icons/bi";
import { MdFillCheck, MdOutlineEdit, MdOutlineSearch } from "solid-icons/md";
import { setPaletteOpen } from "./search/search";
import { useI18n } from "@utsukta/spa-core/i18n";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import { useViewerRole, usePageNick } from "@utsukta/spa-core/store/site-config";
import { editingWidgets, setEditingWidgets } from "@utsukta/spa-core/store/widget-layout";
import { openFeedModal } from "@utsukta/spa-core/store/feed-modal";
import { IconButton } from "@ui/Button";

const CHANNEL_CONTEXT_MODULES = ["channel", "profile", "articles"];

/**
 * The utility icon row (language, theme, edit-layout, feed, help, site info).
 * Split out of the sidebar component so the mobile app drawer can put the
 * same controls directly under the user row.
 */
export function NavUtilityIcons(props: { moduleId?: string; class?: string }) {
  const { t } = useI18n();
  const viewerRole = useViewerRole();
  const isOwner = () => viewerRole() === "owner";
  const pageNick = usePageNick();
  const showFeedIcon = () => !isOwner() && CHANNEL_CONTEXT_MODULES.includes(props.moduleId ?? "");
  return (
    <div class={props.class ?? "mt-3 pt-2 border-t border-rim flex items-center gap-[2px] px-[4px] justify-evenly"}>
      {/* Desktop only: on mobile the app drawer's own search is the palette. */}
      <IconButton
        label={t("layout.palette_open")}
        class="p-[8px] hidden lg:inline-flex"
        onClick={() => setPaletteOpen(true)}
      >
        <MdOutlineSearch size={18} />
      </IconButton>
      <div ref={helpable(() => "nav.language")}>
        <LanguageSwitcher />
      </div>
      <div ref={helpable(() => "nav.theme")}>
        <ThemeToggle />
      </div>
      <Show when={isOwner()}>
        <IconButton
          label={editingWidgets() ? t("widgets.done_editing") : t("widgets.edit_layout")}
          pressed={editingWidgets()}
          class="p-[8px]"
          onClick={() => setEditingWidgets(!editingWidgets())}
          data-tour="nav.edit_layout"
          data-key="layout.edit"
          ref={helpable(() => "widgets.entering_edit_mode")}
        >
          <Show when={editingWidgets()} fallback={<MdOutlineEdit size={18} />}>
            <MdFillCheck size={18} />
          </Show>
        </IconButton>
      </Show>
      <Show when={showFeedIcon()}>
        <IconButton
          label={t("widgets.rss_feeds")}
          class="p-[8px]"
          onClick={() => openFeedModal(pageNick())}
        >
          <BiRegularRss size={18} />
        </IconButton>
      </Show>
      <div ref={helpable(() => "nav.help_mode")}>
        <HelpTrigger />
      </div>
      <div ref={helpable(() => "nav.siteinfo")}>
        <a
          href="/siteinfo"
          title={t("ui.site_info")}
          class="inline-flex items-center justify-center p-[8px] rounded-lg text-muted hover:bg-elevated hover:text-txt transition-colors"
        >
          <BiRegularInfoCircle size={18} />
        </a>
      </div>
    </div>
  );
}
