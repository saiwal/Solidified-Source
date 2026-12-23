// "Topics": a channel's most used hashtags and categories, as links to their
// topic pages. Placed by the user; list or cloud, and how many, per instance.
import { For, Show } from "solid-js";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { rainbowStyle } from "@/shared/stream/components/rainbow";
import { MdOutlineTopic } from "solid-icons/md";
import { chipClass } from "@ui/Chip";
import { WidgetShell } from "@ui/WidgetShell";
import { fetchTopics, topicPath, type TopicName } from "./api";

export default function TopicsWidget(props: WidgetProps) {
  const { t } = useI18n();
  const nick = usePageNick();
  const [topics] = createAsyncResource("topics", nick, fetchTopics);
  return (
    <AsyncBoundary quiet>
      <Show when={topics()?.length}>
        <WidgetShell title={t("graph.topics")} icon={<MdOutlineTopic size={16} />}
          footer={<a href={`/topic/${nick()}`} class="text-xs text-accent-txt hover:underline">{t("graph.all_topics")}</a>}>
          <TopicLinks nick={nick()!} topics={topics()!.slice(0, Number(props.config?.count) || 10)}
            cloud={props.config?.style === "cloud"} rainbow={props.config?.rainbow === true} />
        </WidgetShell>
      </Show>
    </AsyncBoundary>
  );
}

export function TopicLinks(props: { nick: string; topics: TopicName[]; cloud?: boolean; rainbow?: boolean }) {
  return (
    <Show when={props.cloud} fallback={
      <ul class="py-1">
        <For each={props.topics}>
          {(tp) => (
            <li>
              <a href={topicPath(props.nick, tp.name)} class="flex items-center gap-2 px-(--ws-px) py-2 text-sm text-txt hover:bg-elevated transition-colors">
                <span class={`min-w-0 flex-1 truncate ${props.rainbow ? "rainbow-text" : ""}`} style={rainbowStyle(tp.name, props.rainbow)}>{tp.name}</span>
                <span class="text-xs text-muted">{tp.count}</span>
              </a>
            </li>
          )}
        </For>
      </ul>
    }>
      <ul class="flex flex-wrap gap-1.5 px-(--ws-px) py-3">
        <For each={props.topics}>
          {(tp) => (
            <li class="max-w-full">
              <a href={topicPath(props.nick, tp.name)} class={`${chipClass("neutral", "sm")} max-w-full`}>
                <span class={`truncate ${props.rainbow ? "rainbow-text" : ""}`} style={rainbowStyle(tp.name, props.rainbow)}>{tp.name}</span>
              </a>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}
