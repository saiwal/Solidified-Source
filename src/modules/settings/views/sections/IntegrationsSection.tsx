import { Show, For, createSignal, createMemo } from "solid-js";
import type { JSX } from "@solidjs/web";
import { toast } from "@utsukta/spa-core/store/toast";
import { useQuery, useQueryClient } from "@utsukta/spa-core/lib/query";
import SubPageContent from "@/shared/views/SubPageContent";
import { getNavIcon, biToNavIcon } from "@/shared/views/NavItem";
import { MdOutlineSettings } from "solid-icons/md";
import { refetchNavData } from "@utsukta/spa-core/store/nav-store";
import { useI18n } from "@utsukta/spa-core/i18n";
import { appDescription, appLabel } from "@utsukta/spa-core/lib/app-labels";
import { appNavigable } from "@utsukta/spa-core/lib/useNav";
import { appSupport } from "../../app-support";
import NsfwConfigModal from "./NsfwConfigModal";
import CardsConfigModal from "./CardsConfigModal";
import ArticlesConfigModal from "./ArticlesConfigModal";
import { fetchIntegrations, type IntegrationApp } from "./AppConfigModal";
import StartpageConfigModal from "./StartpageConfigModal";
import { frontendFeatureEnabled, getModules } from "@utsukta/spa-core/module-registry";
import { disabledFrontendModules, setFrontendModuleEnabled } from "@utsukta/spa-core/store/disabled-frontend-modules";
import { IconButton } from "@ui/Button";
import { integrationAction, refreshNav } from "@/shared/views/layout/nav-arrange";
import { SearchField } from "@ui/SearchField";
import { Switch } from "@ui/Toggle";
import { EmptyState } from "@ui/EmptyState";
import { Tabs } from "@ui/Tabs";
import { Card } from "@ui/Card";
import { ListRowSkeletons } from "@/shared/views/ui";
import AppTile from "./AppTile";

type AppEntry = IntegrationApp;

/** Installed apps that get a gear on their row (lowercased app names). */
const CONFIGURABLE_APPS = new Set(["nsfw", "cards", "startpage", "articles"]);

type FilterTab = "all" | "installed" | "available";

// One list holds Hubzilla apps and the SPA's own optional modules, whose
// switch is a frontend feature.
interface Row {
  key: string;
  label: string;
  description: string;
  icon: JSX.Element;
  enabled: boolean;
  app?: AppEntry;
  /** No page here, and we can't say what else it does. */
  noPage?: boolean;
  /** The frontend feature its switch flips. */
  feature?: string;
}

function AppIcon(props: { app: AppEntry }) {
  const isUrl = () => props.app.photo !== "" && !props.app.photo.startsWith("icon:");
  const iconKey = () =>
    biToNavIcon(props.app.photo.startsWith("icon:") ? props.app.photo.slice(5) : "") || props.app.name.toLowerCase();
  return (
    <Show when={isUrl()} fallback={getNavIcon(iconKey(), 18)}>
      {/* Decorative: the app's name is right beside it. */}
      <img src={props.app.photo} alt="" class="h-full w-full object-cover p-2" />
    </Show>
  );
}

export default function IntegrationsSection() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const query = useQuery(() => ({
    queryKey: ["settings", "integrations"] as const,
    queryFn: fetchIntegrations,
  }));
  const [search, setSearch] = createSignal("");
  const [filter, setFilter] = createSignal<FilterTab>("all");
  // Which installed app's config dialog is open, by lowercased app name.
  const [configApp, setConfigApp] = createSignal<string | null>(null);

  const rows = createMemo<Row[]>(() => {
    const apps: Row[] = (query.data?.apps ?? []).flatMap((app) => {
      const support = appSupport(app, window.location.origin, appNavigable);
      return support === "hidden" ? [] : [{
        key: `app:${app.name}`,
        label: appLabel(app.name, t),
        description: appDescription(app.name, app.description),
        icon: <AppIcon app={app} />,
        enabled: app.installed,
        noPage: support === "unknown",
        app,
      }];
    });

    const str = (v?: string | (() => string)) => (typeof v === "function" ? v() : v) ?? "";
    const disabled = disabledFrontendModules();
    const own: Row[] = getModules().flatMap((mod) => {
      const f = mod.frontendFeature;
      return f ? [{
        key: `own:${mod.id}`,
        label: str(f.label ?? mod.navItem?.label),
        description: str(f.description),
        icon: getNavIcon(mod.navItem?.icon ?? mod.id, 18),
        enabled: frontendFeatureEnabled(f, mod.id, disabled),
        feature: mod.id,
      }] : [];
    });

    return [...apps, ...own].sort((a, b) => a.label.localeCompare(b.label));
  });

  const filtered = createMemo(() => {
    const q = search().toLowerCase();
    return rows().filter((row) => {
      if (filter() === "installed" && !row.enabled) return false;
      if (filter() === "available" && row.enabled) return false;
      if (q && !row.label.toLowerCase().includes(q) && !row.description.toLowerCase().includes(q))
        return false;
      return true;
    });
  });

  // A second click while a row is saving does nothing. Its switch isn't
  // disabled for that: a disabled control loses the keyboard focus.
  const saving = new Set<string>();
  const toggleApp = async (row: Row) => {
    if (saving.has(row.key)) return;
    saving.add(row.key);
    try {
      await integrationAction({ name: row.app!.name, action: row.enabled ? "uninstall" : "install" });
      await refreshNav();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.error_title"));
    } finally {
      saving.delete(row.key);
    }
  };
  // The promise is for Switch, which re-syncs when it settles.
  const toggleRow = (row: Row) => {
    if (row.app) return toggleApp(row);
    setFrontendModuleEnabled(row.feature!, !row.enabled);
  };

  const TABS: { value: FilterTab; labelKey: string }[] = [
    { value: "all",       labelKey: "settings.integ_tab_all" },
    { value: "installed", labelKey: "settings.integ_tab_installed" },
    { value: "available", labelKey: "settings.integ_tab_available" },
  ];

  return (
    <SubPageContent
      title={t("settings.title_integrations")}
      description={t("settings.desc_integrations")}
    >
      <Card class="p-3 sm:p-4 space-y-3">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-1.5">
          <Tabs
            label={t("settings.title_integrations")}
            value={filter()}
            onChange={setFilter}
            items={TABS.map((tab) => ({ value: tab.value, label: t(tab.labelKey as any) }))}
          />
          <SearchField
            class="min-w-40 flex-1"
            value={search()}
            onInput={setSearch}
            label={t("settings.integ_search_placeholder")}
            placeholder={t("settings.integ_search_placeholder")}
            clearLabel={t("ui.clear")}
          />
        </div>

        <p class="px-1.5 text-xs leading-relaxed text-muted">
          {t("settings.integ_nav_hint")}{" "}
          <a href="/settings/navigation" class="text-accent-txt hover:underline">{t("settings.title_navigation")}</a>
        </p>

        <Show when={!query.isPending} fallback={<ListRowSkeletons count={8} />}>
          <Show when={filtered().length > 0} fallback={<EmptyState>{t("settings.integ_no_results")}</EmptyState>}>
            <ul class="space-y-0.5">
              {/* Keyed: a refetch updates the rows in place, so the control
                  you just used keeps its focus. */}
              <For each={filtered()} keyed={(row) => row.key}>
                {(row) => (
                  <AppRow
                    row={row()}
                    onToggle={() => toggleRow(row())}
                    onConfigure={() => setConfigApp(row().app!.name.toLowerCase())}
                  />
                )}
              </For>
            </ul>
          </Show>
        </Show>
      </Card>
      <Show when={configApp() === "nsfw"}>
        <NsfwConfigModal onClose={() => setConfigApp(null)} />
      </Show>

      <Show when={configApp() === "cards"}>
        <CardsConfigModal
          kanban={!!query.data?.kanban}
          onSaved={() => queryClient.invalidateQueries({ queryKey: ["settings", "integrations"] })}
          onClose={() => setConfigApp(null)}
        />
      </Show>

      <Show when={configApp() === "articles"}>
        <ArticlesConfigModal
          reviewers={query.data?.articleReviewers ?? ""}
          onSaved={() => queryClient.invalidateQueries({ queryKey: ["settings", "integrations"] })}
          onClose={() => setConfigApp(null)}
        />
      </Show>

      <Show when={configApp() === "startpage"}>
        <StartpageConfigModal
          startpage={query.data?.startpage ?? ""}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ["settings", "integrations"] });
            refetchNavData();
          }}
          onClose={() => setConfigApp(null)}
        />
      </Show>
    </SubPageContent>
  );
}

/**
 * One app. What it is on the left, its switch on the right; before it the
 * gear of an app with settings of its own, while it is on.
 */
function AppRow(props: { row: Row; onToggle: () => void | Promise<void>; onConfigure: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = createSignal(false);
  const configurable = () => !!props.row.app?.installed && CONFIGURABLE_APPS.has(props.row.app.name.toLowerCase());
  return (
    <li class="group/app grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-1.5 py-2 transition-colors hover:bg-elevated/40">
      <AppTile off={!props.row.enabled}>{props.row.icon}</AppTile>

      <div class="min-w-0">
        <p class={`text-sm font-medium leading-snug ${props.row.enabled ? "text-txt" : "text-muted"}`}>{props.row.label}</p>
        <Show when={props.row.description}>
          {/* Two lines; a tap, or tabbing into the row, shows the rest. */}
          <p
            class={`mt-0.5 text-xs leading-relaxed text-muted ${open() ? "" : "line-clamp-2 group-has-[:focus-visible]/app:line-clamp-none"}`}
            onClick={() => setOpen((o) => !o)}
          >
            {props.row.description}
          </p>
        </Show>
        <Show when={props.row.noPage}>
          <p class="mt-0.5 text-xs italic leading-relaxed text-muted">{t("settings.integ_no_page")}</p>
        </Show>
      </div>

      <div class="flex items-center gap-1">
        <Show when={configurable()}>
          <IconButton label={t("settings.integ_configure")} size="sm" class="text-muted" onClick={props.onConfigure}>
            <MdOutlineSettings size={16} />
          </IconButton>
        </Show>
        <Switch
          checked={props.row.enabled}
          label={`${props.row.enabled ? t("settings.integ_remove") : t("settings.integ_install")}: ${props.row.label}`}
          onChange={props.onToggle}
        />
      </div>
    </li>
  );
}
