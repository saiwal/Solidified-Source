// /topic/:nick/<name> — everything a channel wrote under one hashtag or
// category, each kind in its own section; /topic/:nick lists every topic.
import { For, Show, createSignal, lazy, type JSX } from "solid-js";
import { useLocation, useParams, useSearchParams } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { hydrateRef } from "@utsukta/spa-core/lib/hydrateRef";
import { isolate } from "@utsukta/spa-core/lib/isolate";
import { handleNsfwToggleClick } from "@utsukta/spa-core/lib/nsfw";
import { renderBody } from "@utsukta/spa-core/lib/renderBody";
import { lightboxRef } from "@utsukta/spa-core/lib/useLightbox";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { MdOutlineArticle, MdOutlineHub, MdOutlineRss_feed } from "solid-icons/md";
import { iconButtonClass } from "@ui/Button";
import { cardClass } from "@ui/Card";
import { Chip, chipClass } from "@ui/Chip";
import { EmptyState } from "@ui/EmptyState";
import { ErrorState } from "@ui/ErrorState";
import { ListRow } from "@ui/ListRow";
import { LoadMore } from "@ui/LoadMore";
import { Menu, MenuItem } from "@ui/Menu";
import { SkeletonText } from "@ui/Skeleton";
import { day, EventRow, Lead, Row, Tile } from "@/shared/views/content-list/items";
import { fetchTopic, fetchTopics, topicFromPath, topicPath, TOPIC_TYPES, type TopicItem, type TopicType } from "./api";

const IntroPicker = isolate(lazy(() => import("./IntroPicker")));

export default function TopicView() {
  const location = useLocation();
  return <Show when={topicFromPath(location.pathname)} fallback={<AllTopics />}><OneTopic /></Show>;
}

function AllTopics() {
  const { t } = useI18n();
  const params = useParams<{ nick: string }>();
  const [topics, { refetch }] = createQueryResource("topics", () => params.nick, fetchTopics, { keepPrevious: false });
  return (
    <div class="max-w-5xl mx-auto p-4">
      <section class={`${cardClass()} overflow-clip`}>
        <h1 class="hz-module-title px-5 py-4 text-xl font-bold text-txt border-b border-rim">{t("graph.topics")}</h1>
        <Show when={!topics.error} fallback={<ErrorState class="m-4" message={t("ui.load_failed")} retry={() => void refetch()} />}>
          <Show when={topics()} fallback={<SkeletonText class="p-5" lines={5} />}>
            <Show when={topics()!.length} fallback={<EmptyState>{t("graph.topics_empty")}</EmptyState>}>
              <ul class="divide-y divide-rim">
                <For each={topics()}>
                  {(tp) => (
                    <li>
                      <ListRow href={topicPath(params.nick, tp.name)} class="px-5" title={tp.name}
                        meta={t("graph.topic_updated", { date: day(tp.updated) })}
                        trailing={<span class="text-sm text-muted">{tp.count}</span>} />
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </Show>
        </Show>
      </section>
    </div>
  );
}

function OneTopic() {
  const { t } = useI18n();
  const location = useLocation();
  const params = useParams<{ nick: string }>();
  const [search, setSearch] = useSearchParams<{ type?: string }>();
  const role = useViewerRole();
  // Pinned while leaving, so the page doesn't fetch "" on the way out.
  const [name] = createSignal((prev?: string): string => topicFromPath(location.pathname) || prev || "");
  const type = () => (TOPIC_TYPES as readonly string[]).includes(search.type ?? "") ? (search.type as TopicType) : "";
  // Back to one page when the topic or kind changes.
  const [pages, setPages] = createSignal(() => (void name(), void type(), 1));
  const [topic, { refetch }] = createQueryResource("topic",
    () => ({ nick: params.nick, name: name(), type: type(), pages: pages() }), fetchTopic);
  const [picking, setPicking] = createSignal(false);

  const upcoming = () => topic()?.items.event?.some((e) => e.event?.start && new Date(e.event.start) > new Date());
  const sections = () => {
    const has = TOPIC_TYPES.filter((k) => topic()?.items[k]?.length);
    return upcoming() ? [...has].sort((a, b) => Number(b === "event") - Number(a === "event")) : has;
  };
  const kinds = () => TOPIC_TYPES.filter((k) => topic()?.counts[k]);
  const introHtml = () => { const i = topic()?.intro; return i ? renderBody(i.body, i.mimetype) : ""; };
  const label = (k: TopicType) => t(k === "note" ? "graph.topic_notes_mine" : k === "event" ? "graph.type_event" : `graph.type_${k}`);

  return (
    <div class="max-w-5xl mx-auto p-4">
      <Show when={!topic.error} fallback={<ErrorState message={t("ui.load_failed")} retry={() => void refetch()} />}>
        <article class={`${cardClass()} overflow-clip`}>
          <header class="flex items-start gap-3 px-5 pt-5 pb-4">
            <div class="min-w-0 flex-1">
              <p class="text-xs text-muted">
                <a href={`/topic/${params.nick}`} class="hover:text-accent-txt hover:underline">{t("graph.topics")}</a>
              </p>
              <h1 class="text-2xl font-bold text-txt break-words">{topic()?.name ?? name()}</h1>
              <Show when={topic()?.count}>
                <p class="mt-1 text-xs text-muted">
                  {t(topic()!.count === 1 ? "graph.topic_item" : "graph.topic_items", { count: topic()!.count })}
                  {" · "}{t("graph.topic_updated", { date: day(topic()!.updated) })}
                </p>
              </Show>
            </div>
            <a href={`/graph/${params.nick}?topic=${encodeURIComponent(name())}`} class={iconButtonClass()}
              title={t("graph.show_in_graph")} aria-label={t("graph.show_in_graph")}><MdOutlineHub size={18} /></a>
            <a href={`/spa/feed/${params.nick}?topic=${encodeURIComponent(name())}`} target="_blank" rel="noopener noreferrer"
              class={iconButtonClass()} title={t("widgets.open_feed")} aria-label={t("widgets.open_feed")}><MdOutlineRss_feed size={18} /></a>
            <Show when={role() === "owner"}>
              <Menu label={t("graph.topic_options")}>
                <MenuItem icon={<MdOutlineArticle size={16} />} onClick={() => setPicking(true)}>{t("graph.topic_intro")}</MenuItem>
              </Menu>
            </Show>
          </header>

          <Show when={introHtml() && !type()}>
            <div ref={[lightboxRef(), hydrateRef(introHtml)]} class="prose dark:prose-invert max-w-none px-5 pb-5"
              onClick={(e) => { handleNsfwToggleClick(e); }} innerHTML={introHtml()} />
          </Show>

          <Show when={kinds().length > 1}>
            <div class="flex gap-2 overflow-x-auto px-5 py-3 border-t border-rim" role="group" aria-label={t("graph.item_types")}>
              <Chip size="sm" selected={!type()} onClick={() => setSearch({ type: undefined })}>{t("graph.all")}</Chip>
              <For each={kinds()}>
                {(k) => (
                  <Chip size="sm" selected={type() === k} count={topic()!.counts[k]} onClick={() => setSearch({ type: k })}>{label(k)}</Chip>
                )}
              </For>
            </div>
          </Show>

          <Show when={topic()} fallback={<SkeletonText class="p-5" lines={6} />}>
            <Show when={kinds().length} fallback={<EmptyState>{t("graph.topic_empty")}</EmptyState>}>
              <For each={sections()}>
                {(k) => (
                  <section class="px-5 py-4 border-t border-rim" aria-label={label(k)}>
                    <Show when={kinds().length > 1}>
                      <div class="flex items-baseline justify-between gap-3 mb-3">
                        <h2 class="text-xs font-semibold uppercase tracking-widest text-muted">{label(k)}</h2>
                        <Show when={!type() && topic()!.counts[k]! > topic()!.items[k]!.length}>
                          <a href={`${topicPath(params.nick, name())}?type=${k}`} class="text-xs text-accent-txt hover:underline">
                            {t("graph.show_all", { count: topic()!.counts[k]! })}
                          </a>
                        </Show>
                      </div>
                    </Show>
                    <Section type={k} items={topic()!.items[k]!} />
                    <Show when={!type() && kinds().length === 1 && topic()!.counts[k]! > topic()!.items[k]!.length}>
                      <a href={`${topicPath(params.nick, name())}?type=${k}`} class="block mt-3 text-sm text-accent-txt hover:underline">
                        {t("graph.show_all", { count: topic()!.counts[k]! })}
                      </a>
                    </Show>
                  </section>
                )}
              </For>
              <LoadMore class="px-5 pb-4" hasMore={!!topic()!.has_more} loading={topic.loading} label={t("graph.load_more")}
                onClick={() => setPages((n) => n + 1)} />
            </Show>
            {/* On wider screens the "Related topics" sidebar widget has these. */}
            <Show when={topic()!.related.length}>
              <nav class="md:hidden flex flex-wrap items-center gap-2 px-5 py-4 border-t border-rim" aria-label={t("graph.related_topics")}>
                <span class="text-xs text-muted">{t("graph.related_topics")}</span>
                <For each={topic()!.related}>
                  {(r) => <a href={topicPath(params.nick, r.name)} class={chipClass("neutral", "sm")}>{r.name}</a>}
                </For>
              </nav>
            </Show>
          </Show>
        </article>
      </Show>
      <Show when={picking()}>
        <IntroPicker nick={params.nick} name={name()} current={topic()?.intro?.iid ?? 0}
          onClose={() => setPicking(false)} onSaved={() => { setPicking(false); void refetch(); }} />
      </Show>
    </div>
  );
}

// ── Sections: each kind keeps its own look ──────────────────────────────────

function Section(props: { type: TopicType; items: TopicItem[] }): JSX.Element {
  return (
    <Show when={props.type === "article"} fallback={
      <Show when={props.type === "card"} fallback={
        <ul class="divide-y divide-rim">
          <For each={props.items}>{(it) => <li>{it.event ? <EventRow item={it} /> : <Row item={it} />}</li>}</For>
        </ul>
      }>
        <ul class="grid grid-cols-2 md:grid-cols-3 gap-3">
          <For each={props.items}>{(it) => <li><Tile item={it} /></li>}</For>
        </ul>
      </Show>
    }>
      <div class={props.items.length > 1 ? "grid gap-5 md:grid-cols-2" : ""}>
        <Lead item={props.items[0]} />
        <Show when={props.items.length > 1}>
          <ul class="divide-y divide-rim">
            <For each={props.items.slice(1)}>{(it) => <li><Row item={it} /></li>}</For>
          </ul>
        </Show>
      </div>
    </Show>
  );
}
