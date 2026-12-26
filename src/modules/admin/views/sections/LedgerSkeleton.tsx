import { For } from "solid-js";
import { Card } from "@ui/Card";
import { Skeleton } from "@ui/Skeleton";

/** Addons and Themes while they load: the count, then rows shaped like theirs. */
export default function LedgerSkeleton(props: { class: string }) {
  return (
    <div class="space-y-2" aria-hidden="true">
      <Skeleton class="h-4 w-32" />
      <div class="space-y-2">
        <For each={Array(6).fill(0)}>
          {() => (
            <Card class={`hz-ledger-row ${props.class}`}>
              <div class="flex items-start justify-between gap-4">
                <div class="space-y-1.5 min-w-0">
                  <Skeleton class="h-4 w-32" />
                  <Skeleton class="h-3 w-56 max-w-full" />
                  <Skeleton class="h-3 w-12" />
                </div>
                <Skeleton rounded="full" class="h-5 w-9" />
              </div>
            </Card>
          )}
        </For>
      </div>
    </div>
  );
}
