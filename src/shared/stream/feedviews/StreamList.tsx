// src/shared/stream/feedviews/StreamList.tsx
import { Switch, Match } from "solid-js";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import type { StreamHandlers, ViewMode } from "../types";
import FeedView from "./FeedView";
import MasonryView from "./MasonryView";
import ListView from "./ListView";
import TimelineView from "./TimelineView";


export default function StreamList(props: {
  posts: ThreadNode[];
  viewMode: ViewMode;
  handlers: StreamHandlers;
  // The next page is loading: each view ends in skeletons of its own, inside
  // the same list, grid or timeline, so they stand where the posts will.
  appending?: boolean;
}) {
  return (
    <Switch>
      <Match when={props.viewMode === "feed"}>
        <FeedView posts={props.posts} handlers={props.handlers} appendingCount={props.appending ? 3 : 0} />
      </Match>
      <Match when={props.viewMode === "masonry"}>
        <MasonryView
          posts={props.posts}
          handlers={props.handlers}
          appendingCount={props.appending ? 6 : 0}
        />
      </Match>
      <Match when={props.viewMode === "list"}>
        <ListView posts={props.posts} handlers={props.handlers} appendingCount={props.appending ? 4 : 0} />
      </Match>
      <Match when={props.viewMode === "timeline"}>
        <TimelineView posts={props.posts} handlers={props.handlers} appendingCount={props.appending ? 2 : 0} />
      </Match>
    </Switch>
  );
}
