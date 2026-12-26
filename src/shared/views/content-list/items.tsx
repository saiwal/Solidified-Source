// How one piece of your content looks in a list: topic pages and content lists.
import { Show } from "solid-js";
import { currentLocale, useI18n } from "@utsukta/spa-core/i18n";
import { NodeShape } from "@/modules/graph/NodeShape";
import type { TopicItem } from "@/modules/graph/topics/api";
import { MdOutlineLock } from "solid-icons/md";

export const day = (utc: string) => new Date(utc.replace(" ", "T") + "Z").toLocaleDateString(currentLocale());

function Lock(props: { item: TopicItem }) {
  const { t } = useI18n();
  return <Show when={props.item.private}><MdOutlineLock size={12} class="shrink-0" title={t("graph.not_public")} /></Show>;
}
const Meta = (props: { item: TopicItem }) => (
  <span class="flex items-center gap-1 mt-0.5 text-xs text-muted">{day(props.item.created)}<Lock item={props.item} /></span>
);
const Title = (props: { item: TopicItem }) => {
  const { t } = useI18n();
  return <>{props.item.title || t("graph.hidden_content")}</>;
};

export function Lead(props: { item: TopicItem }) {
  return (
    <a href={props.item.url} class="group block">
      <Show when={props.item.image}>
        <img src={props.item.image!} alt="" loading="lazy" class="w-full aspect-video object-cover rounded-lg bg-elevated mb-3" />
      </Show>
      <span class="block text-lg font-semibold text-txt group-hover:text-accent-txt break-words"><Title item={props.item} /></span>
      <span class="block mt-1 text-sm text-muted line-clamp-3">{props.item.summary}</span>
      <Meta item={props.item} />
    </a>
  );
}

export function Row(props: { item: TopicItem }) {
  return (
    <a href={props.item.url} class="group flex items-start gap-3 py-3">
      <span class="min-w-0 flex-1">
        <Show when={props.item.titled || !props.item.summary}>
          <span class="block text-sm font-medium text-txt group-hover:text-accent-txt break-words"><Title item={props.item} /></span>
        </Show>
        <span class={`block text-sm line-clamp-2 break-words ${props.item.titled ? "text-muted" : "text-txt group-hover:text-accent-txt"}`}>
          {props.item.summary}
        </span>
        <Meta item={props.item} />
      </span>
      <Show when={props.item.image}>
        <img src={props.item.image!} alt="" loading="lazy" class="w-20 h-16 shrink-0 object-cover rounded-lg bg-elevated" />
      </Show>
    </a>
  );
}

export function Tile(props: { item: TopicItem }) {
  return (
    <a href={props.item.url} class="group flex flex-col h-full rounded-lg border border-rim bg-elevated overflow-clip hover:border-rim-strong transition-colors">
      <Show when={props.item.image}>
        <img src={props.item.image!} alt="" loading="lazy" class="w-full aspect-video object-cover" />
      </Show>
      <span class="block p-3">
        <span class="flex items-center gap-1.5 text-sm font-medium text-txt group-hover:text-accent-txt">
          <NodeShape type={props.item.type === "event" ? "post" : props.item.type} /><span class="min-w-0 break-words line-clamp-2"><Title item={props.item} /></span><Lock item={props.item} />
        </span>
        <span class="block mt-1 text-xs text-muted line-clamp-3 break-words">{props.item.summary}</span>
      </span>
    </a>
  );
}

export function EventRow(props: { item: TopicItem }) {
  const { locale } = useI18n();
  // An all-day date has no zone: read it as UTC or it slips a day.
  const fmt = (o: Intl.DateTimeFormatOptions) => {
    const e = props.item.event!;
    return e.start ? new Intl.DateTimeFormat(locale(), e.all_day ? { ...o, timeZone: "UTC" } : o).format(new Date(e.start)) : "";
  };
  return (
    <a href={props.item.url} class="group flex items-center gap-3 py-3">
      <span class="w-12 shrink-0 rounded-lg bg-accent-muted text-accent-txt text-center py-1">
        <span class="block text-lg font-bold leading-tight">{fmt({ day: "numeric" })}</span>
        <span class="block text-[0.625rem] uppercase">{fmt({ month: "short" })}</span>
      </span>
      <span class="min-w-0">
        <span class="block text-sm font-medium text-txt group-hover:text-accent-txt break-words"><Title item={props.item} /></span>
        <span class="block text-xs text-muted break-words">
          {[fmt({ weekday: "short", day: "numeric", month: "short", year: "numeric" }), props.item.event!.all_day ? "" : fmt({ hour: "numeric", minute: "2-digit" }),
            props.item.event!.location].filter(Boolean).join(" · ")}
        </span>
      </span>
    </a>
  );
}

/** Title and date only. */
export function PlainRow(props: { item: TopicItem }) {
  return (
    <a href={props.item.url} class="group block py-2">
      <span class="block text-sm text-txt group-hover:text-accent-txt break-words line-clamp-2"><Title item={props.item} /></span>
      <Meta item={props.item} />
    </a>
  );
}
