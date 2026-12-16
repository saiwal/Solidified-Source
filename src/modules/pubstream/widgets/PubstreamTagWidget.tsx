import { Show } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import TagWidget from "@/shared/stream/components/TagWidget";
import TagListWidget from "@/shared/stream/components/TagListWidget";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";

// Hashtags on the public stream; a click filters the stream through ?tag=.
export default function PubstreamTagWidget(props: WidgetProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTag = () => String(searchParams.tag ?? "");

  const shared = () => ({
    scope: "pub" as const,
    activeTag: activeTag(),
    onTagClick: (tag: string) => setSearchParams({ tag: activeTag() === tag ? undefined : tag }),
    rainbow: props.config?.rainbow === true,
  });

  return (
    <Show when={props.config?.style === "list"} fallback={<TagWidget {...shared()} />}>
      <TagListWidget {...shared()} />
    </Show>
  );
}
