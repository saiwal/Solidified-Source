import { Show, For, createMemo } from "solid-js";
import { useQuery, useMutation, useQueryClient } from "@utsukta/spa-core/lib/query";
import SubPageContent from "@/shared/views/SubPageContent";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { toast } from "@utsukta/spa-core/store/toast";
import { refetchNavData } from "@utsukta/spa-core/store/nav-store";
import { setFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import { hubText } from "@utsukta/spa-core/lib/app-labels";
import { Switch } from "@ui/Toggle";
import { Card } from "@ui/Card";
import { Skeleton } from "@ui/Skeleton";

interface FeatureEntry {
  name: string;
  label: string;
  description: string;
  group: string;
  group_key: string;
  enabled: boolean;
  /** Set by the hub admin (feature_lock); the member's own toggle has no effect. */
  locked?: boolean;
}

interface FeaturesData {
  features: FeatureEntry[];
}

// Feature keys whose toggled state is also surfaced in /spa/nav.
const NAV_AFFECTING_FEATURES = new Set(["nav_channel_select"]);

async function fetchFeatures(): Promise<FeaturesData> {
  const res = await apiFetch("/spa/settings/features");
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const { data } = await res.json();
  return data as FeaturesData;
}

export default function FeaturesSection() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const query = useQuery(() => ({
    queryKey: ["settings", "features"] as const,
    queryFn: fetchFeatures,
  }));

  const grouped = createMemo<[string, FeatureEntry[]][]>(() => {
    const list = query.data?.features ?? [];
    const map = new Map<string, FeatureEntry[]>();
    for (const f of list) {
      const g = hubText(`hub.group_${f.group_key}`, f.group || "");
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(f);
    }
    return [...map.entries()];
  });

  const toggleMutation = useMutation(() => ({
    mutationFn: async ({ name, enabled }: { name: string; enabled: boolean }) => {
      const res = await apiFetch("/spa/settings/features", {
        method: "POST",
        body: JSON.stringify({ feature: name, enabled: enabled ? 0 : 1 }),
      });
      if (!res.ok) throw new Error(t("settings.feat_toggle_failed"));
    },
    onSuccess: (_data, { name, enabled }) => {
      // Patch the cache in place — cheaper than invalidating and refetching
      queryClient.setQueryData<FeaturesData>(["settings", "features"], (prev) =>
        prev
          ? {
              features: prev.features.map((f) =>
                f.name === name ? { ...f, enabled: !enabled } : f,
              ),
            }
          : prev,
      );
      // Keep the app-wide auth/features state (isFeatureEnabled()) in sync too,
      // otherwise gated UI elsewhere doesn't update until a hard reload.
      setFeatureEnabled(name, !enabled);
      // Some feature toggles are also reflected in /spa/nav (e.g. the nav
      // "channels" entry gates on nav_channel_select) — refetch it so the
      // change shows up immediately instead of waiting on the next reload.
      if (NAV_AFFECTING_FEATURES.has(name)) refetchNavData();
    },
    onError: () => {
      toast.error(t("settings.feat_toggle_failed"));
    },
  }));

  const toggle = (name: string, currentlyEnabled: boolean) =>
    toggleMutation.mutate({ name, enabled: currentlyEnabled });

  return (
    <SubPageContent panel={true} title={t("settings.title_features")} description={t("settings.desc_features")}>
      <Show when={query.isError}>
        <p class="text-sm text-muted">{t("settings.feat_load_error")}</p>
      </Show>

      <Show when={query.isPending}>
        <FeaturesSkeleton />
      </Show>

      <Show when={query.data && grouped().length === 0}>
        <p class="text-sm text-muted">{t("settings.feat_no_features")}</p>
      </Show>

      <div class="space-y-8">
        <For each={grouped()}>
          {([groupName, items]) => (
            <div class="space-y-3">
              <Show when={groupName}>
                <h3 class="text-xs font-semibold uppercase tracking-wide text-muted">
                  {groupName}
                </h3>
              </Show>
              <div class="space-y-2">
                <For each={items}>
                  {(feat) => (
                    <FeatureRow
                      feature={feat}
                      isBusy={toggleMutation.isPending && toggleMutation.variables?.name === feat.name}
                      onToggle={() => toggle(feat.name, feat.enabled)}
                    />
                  )}
                </For>
              </div>
            </div>
          )}
        </For>
      </div>
    </SubPageContent>
  );
}

function FeatureRow(props: {
  feature: FeatureEntry;
  isBusy: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const f = props.feature;

  return (
    <Card class="flex items-start gap-4 px-4 py-3">
      <div class="flex-1 min-w-0">
        <p class="text-sm font-medium text-txt">{hubText(`hub.feat_${f.name}`, f.label)}</p>
        <Show when={f.description}>
          <p class="text-xs text-muted mt-0.5 leading-relaxed">{hubText(`hub.feat_${f.name}_desc`, f.description)}</p>
        </Show>
        <Show when={f.locked}>
          <p class="text-xs text-muted mt-1 italic">{t("settings.feat_locked")}</p>
        </Show>
      </div>
      <Switch
        checked={f.enabled}
        disabled={props.isBusy || f.locked}
        onChange={props.onToggle}
        label={f.enabled ? t("settings.feat_toggle_off") : t("settings.feat_toggle_on")}
      />
    </Card>
  );
}

function FeaturesSkeleton() {
  return (
    <div class="space-y-8" aria-hidden="true">
      <For each={[3, 4]}>
        {(rows) => (
          <div class="space-y-3">
            <Skeleton class="h-3 w-24" />
            <div class="space-y-2">
              <For each={Array(rows).fill(0)}>
                {() => (
                  <Card class="flex items-start gap-4 px-4 py-3">
                    <div class="flex-1 min-w-0 space-y-1.5">
                      <Skeleton class="h-4 w-40" />
                      <Skeleton class="h-3 w-64 max-w-full" />
                    </div>
                    <Skeleton rounded="full" class="h-5 w-9" />
                  </Card>
                )}
              </For>
            </div>
          </div>
        )}
      </For>
    </div>
  );
}
