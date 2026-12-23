// Beside a topic page: names found on the same items. Nothing elsewhere.
import { Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import { subjectNickFromPath } from "@utsukta/spa-core/store/site-config";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { MdOutlineTopic } from "solid-icons/md";
import { WidgetShell } from "@ui/WidgetShell";
import { fetchTopic, topicFromPath } from "./api";
import { TopicLinks } from "./TopicsWidget";

export default function RelatedTopicsWidget() {
  const { t } = useI18n();
  const location = useLocation();
  const nick = () => subjectNickFromPath(location.pathname);
  // The page's own query, so this costs no second request.
  const [topic] = createAsyncResource("topic", () => {
    const name = topicFromPath(location.pathname);
    return name ? { nick: nick(), name, type: "", pages: 1 } : null;
  }, fetchTopic);
  return (
    <AsyncBoundary quiet>
      <Show when={topicFromPath(location.pathname) && topic()?.related.length}>
        <WidgetShell title={t("graph.related_topics")} icon={<MdOutlineTopic size={16} />}>
          <TopicLinks nick={nick()} topics={topic()!.related} />
        </WidgetShell>
      </Show>
    </AsyncBoundary>
  );
}
