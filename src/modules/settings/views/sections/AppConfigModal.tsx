// An installed app's config dialog, opened from Settings → Integrations and
// from the app's own page (its header's actions menu). Loads what it needs.
import { Show } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { useQuery, useQueryClient } from "@utsukta/spa-core/lib/query";
import CardsConfigModal from "./CardsConfigModal";
import ArticlesConfigModal from "./ArticlesConfigModal";
import { translate } from "@utsukta/spa-core/i18n";

export interface IntegrationApp {
  name: string;
  description: string;
  photo: string;
  url: string;
  installed: boolean;
  pinned: boolean;
  featured: boolean;
  requires: string;
}

export async function fetchIntegrations(): Promise<{ apps: IntegrationApp[]; kanban: boolean; startpage: string; articleReviewers: string }> {
  const res = await apiFetch("/spa/settings/integrations");
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const { data } = await res.json();
  return { apps: data.apps as IntegrationApp[], kanban: data.kanban === 1, startpage: data.startpage ?? "", articleReviewers: data.article_reviewers ?? "" };
}

export default function AppConfigModal(props: { app: "cards" | "articles"; onClose: () => void }) {
  const queryClient = useQueryClient();
  const query = useQuery(() => ({ queryKey: ["settings", "integrations"] as const, queryFn: fetchIntegrations }));
  const onSaved = () => {
    void queryClient.invalidateQueries({ queryKey: ["settings", "integrations"] });
    void queryClient.invalidateQueries({ queryKey: ["kanban-config"] });
  };
  // Seeded once from the data, so wait for it.
  return (
    <Show when={query.data}>
      {(d) => (
        <Show
          when={props.app === "cards"}
          fallback={<ArticlesConfigModal reviewers={d().articleReviewers} onSaved={onSaved} onClose={props.onClose} />}
        >
          <CardsConfigModal kanban={d().kanban} onSaved={onSaved} onClose={props.onClose} />
        </Show>
      )}
    </Show>
  );
}
