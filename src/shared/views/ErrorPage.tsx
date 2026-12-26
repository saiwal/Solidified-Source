import type { ParentProps } from "solid-js";

/** A page that isn't there or broke. One component for both, so a theme styles
 * it once (hz-error-*). The buttons are the children. */
export default function ErrorPage(props: ParentProps<{ code: string; title: string; text: string }>) {
  return (
    <div class="hz-error-page flex flex-col items-center justify-center min-h-[60vh] gap-4 p-8 text-center">
      <span aria-hidden="true" class="hz-error-code text-8xl font-bold text-accent/40 select-none">{props.code}</span>
      <h1 class="hz-error-title text-2xl font-semibold">{props.title}</h1>
      <p class="hz-error-text text-muted max-w-sm">{props.text}</p>
      <div class="flex flex-wrap justify-center gap-3 mt-2">{props.children}</div>
    </div>
  );
}
