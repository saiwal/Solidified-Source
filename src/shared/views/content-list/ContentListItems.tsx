import { For, Show } from "solid-js";
import type { TopicItem } from "@/modules/graph/topics/api";
import type { ListConfig } from "./config";
import { EventRow, PlainRow, Row, Tile } from "./items";

/** `wide`: two tiles across even on a phone (a page's text); a sidebar has one. */
export default function ContentListItems(props: { items: TopicItem[]; look: ListConfig["look"]; wide?: boolean }) {
  return (
    <Show when={props.look === "tiles"} fallback={
      <ul class="divide-y divide-rim">
        <For each={props.items}>
          {(it) => <li>{it.event ? <EventRow item={it} /> : props.look === "thumbs" ? <Row item={it} /> : <PlainRow item={it} />}</li>}
        </For>
      </ul>
    }>
      <div class="@container">
        <ul class={`grid gap-3 @xl:grid-cols-3 ${props.wide ? "grid-cols-2" : "@xs:grid-cols-2"}`}>
          <For each={props.items}>
            {(it) => (
              <li>
                <Show when={it.event} fallback={<Tile item={it} />}>
                  <div class="h-full rounded-lg border border-rim bg-elevated px-3"><EventRow item={it} /></div>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </div>
    </Show>
  );
}
