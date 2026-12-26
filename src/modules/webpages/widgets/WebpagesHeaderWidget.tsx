import { Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { MdOutlineAdd } from 'solid-icons/md';
import { usePageNick, useViewerRole } from '@utsukta/spa-core/store/site-config';
import { useI18n } from '@utsukta/spa-core/i18n';
import { usePageOwnerName } from "@/shared/lib/pageOwnerName";
import { useWebpagesList, type WebpagesList } from '../lib/isWebpagesList';
import { setCreating } from '../store';
import PageActions from "@/shared/views/layout/PageActions";
import { Tabs } from "@ui/Tabs";

export default function WebpagesHeaderWidget() {
  const { t } = useI18n();
  const owner = usePageOwnerName();
  const nick = usePageNick();
  const list = useWebpagesList();
  const navigate = useNavigate();
  const viewerRole = useViewerRole();
  const isOwner = () => viewerRole() === 'owner';
  const path = (tab: WebpagesList) => `/webpages/${nick()}${tab === 'pages' ? '' : `/${tab}`}`;
  const toggleForm = () => setCreating((open) => !open);

  return (
    <Show when={list()}>
      {(tab) => (
        <div class="max-w-5xl mx-auto px-4 md:px-6 pt-6">
          <div class="flex items-center justify-between gap-x-4 gap-y-2 flex-wrap">
            <h1 class="hz-module-title text-lg font-semibold text-txt">{owner() === null ? t("webpages.title_mine") : t("webpages.title_of", { name: owner()! })}</h1>
            <Show when={isOwner()}>
              <Tabs<WebpagesList>
                label={t('nav.webpages')}
                class="mx-auto"
                value={tab()}
                onChange={(next) => navigate(path(next))}
                items={[
                  { value: 'pages', label: t('webpages.pages') },
                  { value: 'menus', label: t('webpages.manage_menus') },
                  { value: 'layouts', label: t('webpages.manage_layouts') },
                  { value: 'blocks', label: t('webpages.manage_blocks') },
                ]}
              />
            </Show>
            <PageActions actions={[
              { label: t('webpages.new_page'), icon: MdOutlineAdd, href: `/webpages/${nick()}/new`, primary: true, iconOnly: true, show: isOwner() && tab() === 'pages' },
              { label: t('webpages.new_menu'), icon: MdOutlineAdd, onClick: toggleForm, primary: true, iconOnly: true, show: isOwner() && tab() === 'menus' },
              { label: t('webpages.new_template'), icon: MdOutlineAdd, onClick: toggleForm, primary: true, iconOnly: true, show: isOwner() && tab() === 'layouts' },
              { label: t('webpages.new_block'), icon: MdOutlineAdd, href: `/webpages/${nick()}/blocks/new`, primary: true, iconOnly: true, show: isOwner() && tab() === 'blocks' },
            ]} />
          </div>
          <div class="border-t border-rim mt-4" />
        </div>
      )}
    </Show>
  );
}
