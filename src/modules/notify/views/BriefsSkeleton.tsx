import { For } from "solid-js";
import { Card } from "@ui/Card";
import { Skeleton } from "@ui/Skeleton";

/** The notification lists while they load: a row's parts, theme hooks included. */
export default function BriefsSkeleton() {
  return (
    <Card raised class="hz-briefs-list overflow-hidden divide-y divide-rim" aria-hidden="true">
      <For each={[1, 2, 3, 4]}>
        {() => (
          <div class="hz-brief flex items-start gap-3 px-4 py-3">
            <Skeleton rounded="full" class="hz-avatar hz-face w-8 h-8" />
            <div class="hz-brief-body min-w-0 flex-1 space-y-2">
              <div class="hz-brief-text"><Skeleton class="h-3.5 w-64 max-w-full" /></div>
              <div class="hz-brief-when"><Skeleton class="h-3 w-16" /></div>
            </div>
          </div>
        )}
      </For>
    </Card>
  );
}
