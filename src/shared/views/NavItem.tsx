import { Show, createSignal, type Component } from "solid-js";
import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { useI18n } from "@utsukta/spa-core/i18n";
import { biToNavIcon } from "@utsukta/spa-core/lib/nav-api";
export { biToNavIcon };
import {
  MdFillHome,
  MdFillGrid_view,
  MdFillSpace_dashboard,
  MdFillMail,
  MdFillImage,
  MdFillFolder,
  MdFillCalendar_month,
  MdFillChat,
  MdFillBookmark,
  MdFillArticle,
  MdFillShopping_cart,
  MdFillHelp,
  MdFillWeb,
  MdFillEdit_note,
  MdFillPeople,
  MdFillAccount_tree,
  MdFillPublic,
  MdFillLock,
  MdFillView_column,
  MdFillSettings,
  MdFillManage_accounts,
  MdFillLogout,
  MdFillLogin,
  MdFillPerson_add,
  MdFillAdmin_panel_settings,
  MdFillPerson,
  MdFillEdit,
  MdFillGrid_on,
  MdFillNote,
  MdFillHardware,
  MdFillVideogame_asset,
  MdFillLibrary_music,
  MdFillForum,
  MdOutlineDrag_indicator,
  MdFillGavel,
  MdFillStyle,
  MdFillPoll,
  MdFillHub,
  MdFillMode_comment,
  MdFillSearch,
  MdFillLink,
  MdFillOpen_in_new,
  MdFillMenu,
  MdFillExpand_more,
} from "solid-icons/md";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import { IconButton } from "@ui/Button";
import { CountBadge } from "@ui/Badge";
import { Collapsible } from "@ui/Collapsible";
import { MenuAccordion, menuHas } from "./MenuTree";
import { useNavLink } from "./nav-link";


const ICON_MAP: Record<string, (size: number) => JSX.Element> = {
  home: (s) => <MdFillHome size={s} />,
  grid: (s) => <MdFillGrid_view size={s} />,
  dashboard: (s) => <MdFillSpace_dashboard size={s} />,
  hq: (s) => <MdFillSpace_dashboard size={s} />,
  mail: (s) => <MdFillMail size={s} />,
  image: (s) => <MdFillImage size={s} />,
  photos: (s) => <MdFillImage size={s} />,
  folder: (s) => <MdFillFolder size={s} />,
  files: (s) => <MdFillFolder size={s} />,
  cloud: (s) => <MdFillFolder size={s} />,
  calendar: (s) => <MdFillCalendar_month size={s} />,
  chat: (s) => <MdFillChat size={s} />,
  bookmark: (s) => <MdFillBookmark size={s} />,
  article: (s) => <MdFillArticle size={s} />,
  articles: (s) => <MdFillArticle size={s} />,
  cards: (s) => <MdFillStyle size={s} />,
  cart: (s) => <MdFillShopping_cart size={s} />,
  help: (s) => <MdFillHelp size={s} />,
  webpages: (s) => <MdFillWeb size={s} />,
  wiki: (s) => <MdFillEdit_note size={s} />,
  connections: (s) => <MdFillPeople size={s} />,
  directory: (s) => <MdFillAccount_tree size={s} />,
  public: (s) => <MdFillPublic size={s} />,
  groups: (s) => <MdFillLock size={s} />,
  pdl: (s) => <MdFillView_column size={s} />,
  network: (s) => <MdFillGrid_on size={s} />,
  // A single post (search results) — not the Network feed's RSS icon.
  post: (s) => <MdFillMode_comment size={s} />,
  pubstream: (s) => <MdFillPublic size={s} />,
  channel: (s) => <MdFillPerson size={s} />,
  settings: (s) => <MdFillSettings size={s} />,
  manage: (s) => <MdFillManage_accounts size={s} />,
  logout: (s) => <MdFillLogout size={s} />,
  login: (s) => <MdFillLogin size={s} />,
  remote: (s) => <MdFillLogin size={s} />,
  navhome: (s) => <MdFillHome size={s} />,
  register: (s) => <MdFillPerson_add size={s} />,
  admin: (s) => <MdFillAdmin_panel_settings size={s} />,
  person: (s) => <MdFillPerson size={s} />,
  edit: (s) => <MdFillEdit size={s} />,
  notepad: (s) => <MdFillNote size={s} />,
  graph: (s) => <MdFillHub size={s} />,
  tools: (s) => <MdFillHardware size={s} />,
  search: (s) => <MdFillSearch size={s} />,
	games: (s) => <MdFillVideogame_asset size={s}/>,
  jellyfin: (s) => <MdFillLibrary_music size={s} />,
  matrix: (s) => <MdFillForum size={s} />,
  moderate: (s) => <MdFillGavel size={s} />,
  poll: (s) => <MdFillPoll size={s} />,
  link: (s) => <MdFillLink size={s} />,
  external: (s) => <MdFillOpen_in_new size={s} />,
  menu: (s) => <MdFillMenu size={s} />,
};

export function getNavIcon(token?: string, size = 20): JSX.Element {
  if (!token) return <MdFillGrid_view size={size} />;
  const f = ICON_MAP[token];
  return f ? f(size) : <MdFillGrid_view size={size} />;
}

interface Props {
  href: string | (() => string);
  label: string | (() => string);
  icon?: string;
  /** NavItemDef.link: one somebody added. */
  link?: boolean;
  /** Live count badge (an unread total). Falsy = nothing rendered. */
  badge?: () => number | undefined;
  /** Renders a drag handle beside the link so the item can be reordered. */
  draggable?: boolean;
  dragging?: boolean;
  onDragHandlePointerDown?: (e: PointerEvent) => void;
  onDragHandleKeyDown?: (e: KeyboardEvent) => void;
}

const itemClass =
  "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 " +
  "text-sm text-muted transition-colors duration-150 " +
  "hover:bg-elevated hover:text-txt";

const activeClass = "data-active:!bg-elevated data-active:!text-txt data-active:font-medium";

const NavItem: Component<Props> = (props) => {
  const { t } = useI18n();
  const href = () =>
    typeof props.href === "function" ? props.href() : props.href;
  const label = () =>
    typeof props.label === "function" ? props.label() : props.label;

  // Absolute URLs (http/https) must do a hard navigation so the target
  // domain serves its own theme rather than the SPA intercepting the route.
  // (An added link opens in its own way: useNavLink.)
  const isAbsolute = () => !props.link && /^https?:\/\//.test(href());
  const navLink = useNavLink();
  const anchor = () => navLink({ href: href(), link: props.link });

  // The current item is the router's `data-active` (path or path prefix, query
  // ignored), which it sets on every <a href> it routes. Don't bind
  // aria-current="page" here too: the router owns that attribute (exact match,
  // query included) and removes a "page" it wrote first, so after arriving by a
  // nav click, adding a query (a sort, a filter) cleared ours for good.

  const content = () => (
    <>
      <span aria-hidden="true" class="shrink-0 w-5 h-5 flex items-center justify-center">
        {getNavIcon(props.icon, 20)}
      </span>
      <span class="truncate leading-tight label">{label()}</span>
      <CountBadge n={Number(props.badge?.() ?? 0)} class="ml-auto label" />
    </>
  );

  const link = () => (
    <Show
      when={isAbsolute()}
      fallback={
        <a
          href={href()}
          target={anchor().target}
          rel={anchor().rel}
          onClick={(e) => anchor().open?.(e)}
          class={`${itemClass} ${activeClass}`}
        >
          {content()}
        </a>
      }
    >
      <a
        href={href()}
        class={itemClass}
        onClick={(e) => {
          e.preventDefault();
          window.location.replace(href());
        }}
      >
        {content()}
      </a>
    </Show>
  );

  return (
    <Show when={props.draggable} fallback={link()}>
      <div
        class={["flex items-center gap-0.5 rounded-xl transition-opacity", { "opacity-50": props.dragging }]}
      >
        <div class="flex-1 min-w-0">{link()}</div>
        <IconButton
          label={t("nav.drag_reorder")}
          size="sm"
          class="shrink-0 touch-none"
          onPointerDown={props.onDragHandlePointerDown}
          onKeyDown={props.onDragHandleKeyDown}
        >
          <MdOutlineDrag_indicator size={16} />
        </IconButton>
      </div>
    </Show>
  );
};

/** A webpage menu in the rail (NavItemDef.items): a row that opens in place. Open on a page of its own until folded. */
export function NavMenu(props: { item: NavItemDef }) {
  const location = useLocation();
  const [toggled, setToggled] = createSignal<boolean>();
  const here = () => menuHas(props.item.items!, location.pathname);
  const open = () => toggled() ?? here();
  return (
    <Collapsible
      open={open()}
      onOpenChange={setToggled}
      panelClass="pl-3 pt-0.5 text-muted"
      header={(trigger) => (
        <button type="button" {...trigger} data-active={here() && !open() ? "" : undefined} class={`${itemClass} ${activeClass} w-full`}>
          <span aria-hidden="true" class="shrink-0 w-5 h-5 flex items-center justify-center">{getNavIcon(props.item.icon, 20)}</span>
          <span class="min-w-0 flex-1 truncate text-left leading-tight label">
            {typeof props.item.label === "function" ? props.item.label() : props.item.label}
          </span>
          <MdFillExpand_more size={16} aria-hidden="true" class={`shrink-0 transition-transform ${open() ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      <MenuAccordion items={props.item.items!} />
    </Collapsible>
  );
}

export default NavItem;
