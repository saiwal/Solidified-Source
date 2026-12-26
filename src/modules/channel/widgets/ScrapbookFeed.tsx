// The scrapbook layout of channel.feed.
import { Show } from "solid-js";
import { posts, loading, loadingMore, streamHandlers } from "../store";
import ScrapbookView, { ScrapbookPlaceholder } from "@/shared/stream/feedviews/ScrapbookView";

export default function ScrapbookBody() {
  return (
    <Show when={!loading()} fallback={<ScrapbookPlaceholder />}>
      <ScrapbookView posts={posts()} handlers={streamHandlers} appending={loadingMore() ? 4 : 0} />
    </Show>
  );
}
