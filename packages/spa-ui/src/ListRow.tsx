// solidified's implementation of the list-row contract
// (spa-core types/ui.types.ts). One row shell: leading slot, text stack, trailing
// slot, and the time: at the end of the title's line, or over the row's actions in
// a column of their own; renders a link, a button, or a static row depending on
// the props.
import { Show, children, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { ListRowProps } from "@utsukta/spa-core/types/ui.types";

const filled = (v: unknown) => v != null && v !== false && !(Array.isArray(v) && !v.length);

export function ListRow(props: ListRowProps) {
  // Read once: every read of a JSX prop builds fresh nodes.
  const time = children(() => props.time);
  const actions = children(() => props.actions);
  const interactive = () => !!(props.href || props.onClick);
  const rowClass = () =>
    `hz-row group/row flex items-start gap-3 px-(--row-px,0.75rem) py-2 transition-colors ${interactive() ? "hover:bg-elevated" : ""} ${props.class ?? ""}`;

  const tab = () => (props.external ? { target: "_blank", rel: "noopener noreferrer" } : {});

  const timeEl = () => (
    <span class="hz-row-time shrink-0 text-xs leading-5 text-muted tabular-nums">{time()}</span>
  );

  const body = (title: () => JSX.Element) => (
    <>
      <Show when={props.leading}>
        <span class="shrink-0">{props.leading}</span>
      </Show>
      <span class="min-w-0 flex-1">
        <Show
          when={filled(time()) && !filled(actions())}
          fallback={<span class="hz-row-title block text-sm text-txt leading-snug">{title()}</span>}
        >
          <span class="hz-row-title flex items-baseline gap-2 text-sm text-txt leading-snug">
            <span class="min-w-0 flex-1">{title()}</span>
            {timeEl()}
          </span>
        </Show>
        <Show when={props.subtitle}>
          <span class="hz-row-sub block text-xs text-muted mt-0.5">{props.subtitle}</span>
        </Show>
        <Show when={props.meta}>
          <span class="hz-row-meta block text-[0.625rem] text-muted mt-0.5">{props.meta}</span>
        </Show>
      </span>
      <Show when={props.trailing}>
        <span class="shrink-0">{props.trailing}</span>
      </Show>
      <Show when={filled(actions())}>
        <span class="hz-row-end shrink-0 self-stretch flex flex-col items-end justify-between">
          <Show when={filled(time())}>{timeEl()}</Show>
          {/* The buttons' own padding may overlap the time and the row's edge: two lines, no taller.
              A switch stays in sight: on or off, it says something about the row. */}
          <span
            class="hz-row-actions flex items-center -mt-1 -mb-1.5 -mr-1.5 *:transition-[color,background-color,opacity]
                   [@media(hover:hover)]:[.hz-row:not(:hover,:focus-within)_&>:not([aria-pressed])]:opacity-0"
          >
            {actions()}
          </span>
        </span>
      </Show>
    </>
  );

  if ("actions" in props) {
    const target = "block w-full text-left rounded focus-visible:outline-2 focus-visible:outline-accent";
    let opener: HTMLElement | undefined;
    // The whole row opens it for the mouse; its buttons keep their own click.
    const open = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("a, button")) opener?.click();
    };
    return (
      <div class={`${rowClass()} ${interactive() ? "cursor-pointer" : ""}`} onClick={open}>
        {body(() => (
          <Show when={interactive()} fallback={props.title}>
            <Show
              when={props.href}
              fallback={
                <button ref={(el) => { opener = el; }} type="button" data-open class={target} onClick={(e) => props.onClick?.(e)}>
                  {props.title}
                </button>
              }
            >
              <a ref={(el) => { opener = el; }} href={props.href} target={tab().target} rel={tab().rel} data-open class={target} onClick={(e) => props.onClick?.(e)}>
                {props.title}
              </a>
            </Show>
          </Show>
        ))}
      </div>
    );
  }
  // What kind of element it is gets decided once; what's in it stays live.
  const kind = untrack(() => (props.href ? "a" : props.onClick ? "button" : "div"));
  if (kind === "a") {
    return (
      <a href={props.href} target={tab().target} rel={tab().rel} class={rowClass()} onClick={(e) => props.onClick?.(e)}>
        {body(() => props.title)}
      </a>
    );
  }
  if (kind === "button") {
    return (
      <button type="button" onClick={(e) => props.onClick?.(e)} class={`${rowClass()} w-full text-left`}>
        {body(() => props.title)}
      </button>
    );
  }
  return <div class={rowClass()}>{body(() => props.title)}</div>;
}
