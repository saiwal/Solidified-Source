import { Show, For, createEffect } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { useAuth } from '@utsukta/spa-core/store/auth-store';
import { usePageNick, useViewerRole } from '@utsukta/spa-core/store/site-config';
import { pages, loading, loadWebpages, removePage, chooseFrontPage } from '../store';
import type { WebPage } from '../api';
import { openShare } from '@utsukta/spa-core/store/share';
import { shareTargetForWebpage } from '@/shared/lib/shareLinks';
import { currentLocale, useI18n } from '@utsukta/spa-core/i18n';
import {
  MdOutlineDescription,
  MdFillLock,
  MdFillLock_open,
  MdFillDelete,
  MdOutlineEdit_note,
  MdOutlineShare,
  MdOutlineHome,
} from 'solid-icons/md';
import { useWebpagesList } from '../lib/isWebpagesList';
import { MdOutlineOpen_in_new } from "solid-icons/md";
import CardShell from "@/shared/stream/CardShell";
import { buttonClass, iconButtonClass } from "@ui/Button";
import { Menu, MenuItem } from "@ui/Menu";
import { Badge } from "@ui/Badge";
import { RemovableChip } from "@ui/Chip";
import { EmptyState } from "@ui/EmptyState";

import { cardClass } from "@ui/Card";
// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(s: string): string {
  if (!s) return '—';
  try {
    return new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString(currentLocale(), {
      year: 'numeric', month: 'short', day: 'numeric',
    });
  } catch { return s; }
}

// ── Page row ──────────────────────────────────────────────────────────────────

function PageRow(props: {
  page: WebPage;
  nick: string;
  isOwner: boolean;
  onDelete: (iid: number) => void;
}) {
  const { t } = useI18n();

  return (
    <div class="hz-imp-row flex items-center gap-3 px-3 py-2.5 rounded-lg group transition-colors hover:bg-elevated">
      <MdOutlineDescription class="w-5 h-5 shrink-0 text-muted select-none" />

      {/* Title + slug */}
      <div class="flex-1 min-w-0">
        <a
          href={props.page.view_url}
          target="_blank"
          rel="noopener noreferrer"
          class="hz-imp-title text-sm font-medium text-txt truncate block hover:text-accent transition-colors"
        >
          {props.page.title || t('webpages.untitled')}
        </a>
        <Show when={props.page.is_front || props.page.categories.length > 0}>
          <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.6875rem]">
            <Show when={props.page.is_front}>
              <Badge size="sm" tone="accent">{t('webpages.front_page')}</Badge>
            </Show>
            <For each={props.page.categories}>
              {(cat) => (
                <a href={`/webpages/${props.nick}?cat=${encodeURIComponent(cat)}`} class="text-accent-txt hover:underline">{cat}</a>
              )}
            </For>
          </span>
        </Show>
        <span class="hz-imp-folio text-[0.6875rem] text-muted font-mono truncate block">
          /{props.page.pagelink}
        </span>
        {/* The two columns a phone has no room for. */}
        <span class="sm:hidden block text-[0.6875rem] text-muted truncate">
          {props.page.is_private ? t('webpages.private_label') : t('webpages.public_label')}
          {' · '}{formatDate(props.page.edited || props.page.created)}
        </span>
      </div>

      {/* Access badge */}
      <span class={`hidden sm:flex items-center gap-1 text-xs shrink-0 ${
        props.page.is_private ? 'text-accent' : 'text-muted'
      }`}>
        <Show when={props.page.is_private} fallback={<MdFillLock_open size={11} />}>
          <MdFillLock size={11} />
        </Show>
        {props.page.is_private ? t('webpages.private_label') : t('webpages.public_label')}
      </span>

      {/* Date */}
      <span class="hz-imp-date hidden md:block text-xs text-muted w-28 text-right shrink-0">
        {formatDate(props.page.edited || props.page.created)}
      </span>

      <div class="flex items-center justify-end gap-1 w-20 shrink-0">
        <Show when={props.isOwner}>
          <a
            href={`/webpages/${props.nick}/edit/${props.page.iid}`}
            data-key="item.edit"
            class={iconButtonClass()}
            title={t('webpages.edit') as string}
            aria-label={t('webpages.edit') as string}
          >
            <MdOutlineEdit_note size={16} />
          </a>
        </Show>
        <Menu label={t('post.more_actions')} class="w-52">
          <MenuItem icon={<MdOutlineOpen_in_new size={16} />} href={props.page.view_url} target="_blank" rel="noopener noreferrer">
            {t('webpages.view')}
          </MenuItem>
          <MenuItem icon={<MdOutlineShare size={16} />} onClick={() => openShare(shareTargetForWebpage(props.nick, props.page))}>
            {t('share.action')}
          </MenuItem>
          <Show when={props.isOwner}>
            <MenuItem
              icon={<MdOutlineHome size={16} />}
              onClick={() => void chooseFrontPage(props.page.is_front ? 0 : props.page.iid, props.nick)}
            >
              {props.page.is_front ? t('webpages.front_page_unset') : t('webpages.front_page_set')}
            </MenuItem>
            <MenuItem danger icon={<MdFillDelete size={16} />} onClick={() => props.onDelete(props.page.iid)}>
              {t('webpages.delete')}
            </MenuItem>
          </Show>
        </Menu>
      </div>
    </div>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton() {
  return (
    <div class="space-y-1 animate-pulse">
      <For each={Array(5).fill(0)}>
        {() => (
          <div class="flex items-center gap-3 px-3 py-2.5">
            <div class="w-5 h-5 rounded bg-overlay shrink-0" />
            <div class="flex-1 space-y-1.5">
              <div class="h-3.5 bg-overlay rounded w-48" />
              <div class="h-2.5 bg-overlay rounded w-32" />
            </div>
            <div class="hidden sm:block w-16 h-3 bg-overlay rounded" />
            <div class="hidden md:block w-24 h-3 bg-overlay rounded" />
            <div class="w-20 h-3 bg-overlay rounded" />
          </div>
        )}
      </For>
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────


// ── WebpagesContentWidget ─────────────────────────────────────────────────────

export default function WebpagesContentWidget() {
  const { t } = useI18n();
  const auth = useAuth();
  const nick = usePageNick();
  const list = useWebpagesList();
  const isList = () => list() === 'pages';
  const viewerRole = useViewerRole();
  const isOwner = () => viewerRole() === 'owner';
  const [searchParams, setSearchParams] = useSearchParams();
  const cat = () => String(searchParams.cat ?? '');
  const shown = () => (cat() ? pages().filter((p) => p.categories.includes(cat())) : pages());

  createEffect(() => ((auth as any).loading || !nick() || !isList() ? null : nick()), (n) => {
    if (n) loadWebpages(n);
  });

  async function handleDelete(iid: number) {
    const page = pages().find((p) => p.iid === iid);
    const label = page?.title || t('webpages.untitled');
    if (!confirm(`${label}\n${t('webpages.delete_confirm')}`)) return;
    await removePage(iid, nick());
  }

  return (
    <Show when={isList()}>
      <div class="max-w-3xl mx-auto px-4 md:px-6 pb-6 space-y-4">
        <Show when={cat()}>
          <RemovableChip onRemove={() => setSearchParams({ cat: undefined })} removeLabel={t('webpages.clear_category')}>{cat()}</RemovableChip>
        </Show>
        {/* Labels + list share one reading panel, like a webpage. */}
        {/* hz-imp-*: hooks for overlay themes (gazette's imposition sheet). */}
        <div class={`hz-imp-sheet ${cardClass()} p-1.5`}>
        {/* Column labels */}
        <div class="hz-imp-heads flex items-center gap-3 px-3 pt-1.5 pb-2 mb-1 border-b border-rim text-[0.625rem] font-semibold uppercase tracking-wide text-muted select-none">
          <span class="w-5 shrink-0" />
          <span class="flex-1">{t('webpages.col_title')}</span>
          <span class="hidden sm:block w-20 shrink-0 text-right">{t('webpages.col_visibility')}</span>
          <span class="hidden md:block w-28 shrink-0 text-right">{t('webpages.col_last_edited')}</span>
          <span class="w-20 shrink-0" />
        </div>

        {/* List */}
        <Show when={!loading()} fallback={<Skeleton />}>
          <Show
            when={shown().length > 0}
            fallback={
              <EmptyState
                icon={<MdOutlineDescription />}
                action={
                  <Show when={isOwner()}>
                    <a href={`/webpages/${nick()}/new`} class={buttonClass("primary", "sm")}>{t("webpages.create_first")}</a>
                  </Show>
                }
              >
                {t("webpages.no_webpages")}
              </EmptyState>
            }
          >
            <div class="space-y-0.5">
              <For each={shown()}>
                {(page) => (<CardShell uuid={page.mid}>
                  <PageRow
                    page={page}
                    nick={nick()}
                    isOwner={isOwner()}
                    onDelete={handleDelete}
                  /></CardShell>
                )}
              </For>
            </div>
          </Show>
        </Show>
        </div>
      </div>
    </Show>
  );
}
