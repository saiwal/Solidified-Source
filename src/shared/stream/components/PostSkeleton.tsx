// A post still loading: PostCard's own markup, row by row and hook by hook, so
// an overlay theme that re-lays posts out re-lays this one the same way.
// `seamless` and `split` are PostCard's: the pop-up, and its full view with the
// comments in a column of their own.
import { For, Show } from "solid-js";
import { Skeleton, SkeletonText } from "@ui/Skeleton";

export default function PostSkeleton(props: { seamless?: boolean; split?: boolean }) {
  return (
    <div
      class={
        (props.seamless
          ? "hz-post-detail hz-glass-clear relative bg-surface p-3 wide-md:p-5"
          : "hz-post relative bg-surface border border-rim rounded-2xl p-3 wide-md:p-5 mb-4 shadow-sm") +
        (props.split ? " grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] h-full !p-0" : "")
      }
      aria-hidden="true"
    >
      <div data-col="post" class={props.split ? "p-5" : undefined}>
        <div class="hz-post-head flex items-start gap-3">
          <div class="relative shrink-0"><Skeleton rounded="full" class="hz-post-avatar w-11 h-11" /></div>
          <div class="hz-post-by flex flex-col min-w-0">
            <div class="flex items-center h-6"><Skeleton class="h-3.5 w-32 max-w-full" /></div>
            <div class="flex items-center h-4"><Skeleton class="h-3 w-24 max-w-full" /></div>
          </div>
          <div class="hz-post-when ml-auto flex items-center shrink-0"><Skeleton class="hz-post-date h-3 w-16" /></div>
        </div>
        <div class="mt-4"><div><SkeletonText lines={3} class="hz-post-body" /></div></div>
        <div class="hz-post-actions mt-4 pt-3 border-t border-rim flex items-center gap-0.5">
          <For each={[0, 1, 2]}>{() => <span class="flex items-center h-8 px-2"><Skeleton class="h-3 w-6" /></span>}</For>
        </div>
      </div>
      <Show when={props.split}>
        <div class="flex flex-col min-h-0 border-l border-rim">
          <div data-col="comments" class="flex-1 min-h-0 p-5">
            <For each={[0, 1]}>
              {() => (
                <div class="hz-comment relative pl-2 wide-md:pl-3 py-2 wide-md:py-2.5 mb-1">
                  <div class="hz-comment-head flex items-center gap-2 min-w-0">
                    <Skeleton rounded="full" class="w-6 h-6" />
                    <Skeleton class="h-3 w-24 max-w-full" />
                  </div>
                  <SkeletonText lines={2} class="hz-comment-body mt-1.5" />
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
}
