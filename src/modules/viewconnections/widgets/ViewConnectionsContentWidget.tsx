import { Show, For, createSignal, createEffect } from "solid-js";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { toast } from "@utsukta/spa-core/store/toast";
import { MdFillLocation_on, MdOutlineArrow_back, MdOutlineCheck, MdOutlinePerson_add } from "solid-icons/md";
import { fetchConnections, fetchProfile, type ChannelConn } from "@/modules/channel/api";
import { connectToChannel } from "@/modules/directory/connections/api";
import { PlatformIcon } from "@/shared/stream/components/PlatformIcons";
import { reveal } from "@/shared/stream/reveal";
import { Button } from "@ui/Button";
import { cardClass } from "@ui/Card";
import { Avatar } from "@ui/Avatar";
import { EmptyState } from "@ui/EmptyState";
import { Skeleton } from "@ui/Skeleton";

const PAGE = 60;

function ConnectionCard(props: { conn: ChannelConn }) {
  const { t } = useI18n();
  const [connected, setConnected] = createSignal(props.conn.viewer_connected);
  const [busy, setBusy] = createSignal(false);
  const href = () => props.conn.local_nick ? `/channel/${props.conn.local_nick}` : props.conn.url;

  async function connect() {
    setBusy(true);
    try {
      await connectToChannel(props.conn.address || props.conn.url);
      setConnected(true);
      toast.success(t("directory.connected"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ui.err_connect"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      // Slides up as it scrolls into view, staggered — same entrance as stream cards.
      ref={reveal(() => `conn:${props.conn.url}`)}
      class={`hz-item hz-staff-card ${cardClass()} group relative flex flex-col items-center text-center min-w-0 px-3 pt-5 pb-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-black/5`}
    >
      <div class="relative">
        <Avatar src={props.conn.photo} size={18} class="hz-staff-avatar ring-1 ring-rim ring-offset-4 ring-offset-surface transition-all group-hover:ring-accent/60" />
        <span class="absolute -bottom-0.5 -right-0.5 grid place-items-center w-6 h-6 rounded-full bg-surface border border-rim">
          <PlatformIcon url={props.conn.url} network={props.conn.network} size={14} />
        </span>
      </div>

      {/* Stretched link: the whole card opens the channel; the button below sits above it. */}
      <a
        href={href()}
        class="hz-staff-name mt-3 w-full text-sm font-semibold text-txt truncate after:absolute after:inset-0 after:rounded-2xl"
        title={props.conn.name}
      >
        {props.conn.name}
      </a>
      <Show when={props.conn.address}>
        <p class="hz-staff-addr w-full text-[0.7rem] text-muted truncate">{props.conn.address}</p>
      </Show>

      <Show when={props.conn.description}>
        <p class="mt-2 text-xs text-muted/90 italic leading-snug line-clamp-2">{props.conn.description}</p>
      </Show>
      <Show when={props.conn.location}>
        <p class="mt-1.5 max-w-full inline-flex items-center gap-0.5 text-[0.7rem] text-muted">
          <MdFillLocation_on size={12} class="shrink-0 opacity-70" />
          <span class="truncate">{props.conn.location}</span>
        </p>
      </Show>

      <Show when={connected() !== null}>
        <div class="mt-auto pt-3 w-full">
          <div class="pt-3 border-t border-rim/70">
            <Show
              when={!connected()}
              fallback={
                <span class="inline-flex items-center gap-1 text-xs text-muted">
                  <MdOutlineCheck size={14} /> {t("directory.connected")}
                </span>
              }
            >
              <Button variant="ghost" size="sm" class="relative z-10" onClick={connect} disabled={busy()}>
                <MdOutlinePerson_add size={14} />
                {busy() ? t("directory.connecting") : t("directory.connect")}
              </Button>
            </Show>
          </div>
        </div>
      </Show>
    </article>
  );
}

function CardSkeleton() {
  return (
    <div class={`hz-staff-card ${cardClass()} flex flex-col items-center min-w-0 px-3 pt-5 pb-3`} aria-hidden="true">
      <div class="relative"><Skeleton rounded="full" class="hz-avatar hz-staff-avatar w-18 h-18" /></div>
      <div class="hz-staff-name mt-4 max-w-full"><Skeleton class="h-3 w-24 max-w-full" /></div>
      <div class="hz-staff-addr mt-2 max-w-full"><Skeleton class="h-2.5 w-32 max-w-full" /></div>
    </div>
  );
}

// Rendered by the contentTop <Slot>, outside the route, so the nick comes from
// usePageNick() (site-config lists "viewconnections") rather than useParams().
export default function ViewConnectionsContentWidget() {
  const nick = usePageNick();
  const { t } = useI18n();

  // Same key as the contact-card widget, so a visit from the channel page is a cache hit.
  const [profile] = createQueryResource("contact-card", () => nick(), fetchProfile, { keepPrevious: false });
  const [data, { peek }] = createAsyncResource("channel-connections-all", () => nick(), (n: string) =>
    fetchConnections(n, 0, PAGE),
  );

  // Pages past the first, loaded on demand.
  const [more, setMore] = createSignal<ChannelConn[]>([]);
  const [loadingMore, setLoadingMore] = createSignal(false);
  // The slot keeps this widget mounted across /viewconnections/a → /b.
  createEffect(nick, () => { setMore([]); }, { defer: true });

  const conns = () => [...(data()?.connections ?? []), ...more()];
  // peek: the header shows it, and data() there would hold back the whole page.
  const total = () => peek()?.total ?? 0;

  async function loadMore() {
    if (loadingMore()) return;
    setLoadingMore(true);
    const page = await fetchConnections(nick(), conns().length, PAGE);
    setMore((prev) => [...prev, ...(page?.connections ?? [])]);
    setLoadingMore(false);
  }

  return (
    <div class="max-w-5xl mx-auto px-4 py-4 sm:py-6">
      {/* Header: the channel these connections belong to */}
      <header class="relative mb-6 sm:mb-8">
        <div class="h-24 sm:h-32 rounded-2xl overflow-hidden bg-gradient-to-br from-accent/70 via-accent/30 to-transparent">
          <Show when={profile()?.channel_cover}>
            <img src={profile()!.channel_cover} alt="" class="w-full h-full object-cover" />
          </Show>
        </div>
        <a
          href={`/channel/${nick()}`}
          class="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium
                 bg-black/35 text-white backdrop-blur-sm hover:bg-black/50 transition-colors"
        >
          <MdOutlineArrow_back size={14} /> {t("ui.back")}
        </a>

        <div class="flex items-start gap-3 sm:gap-4 px-2 sm:px-5">
          <Show
            when={profile()?.channel_photo_l}
            fallback={<div class="shrink-0 -mt-9 sm:-mt-11 w-18 h-18 sm:w-22 sm:h-22 rounded-full bg-elevated ring-4 ring-base" />}
          >
            <img
              src={profile()!.channel_photo_l}
              alt=""
              class="hz-staff-owner shrink-0 -mt-9 sm:-mt-11 w-18 h-18 sm:w-22 sm:h-22 rounded-full object-cover bg-elevated ring-4 ring-base"
            />
          </Show>
          <div class="min-w-0 pt-2">
            <h1 class="hz-staff-title text-xl sm:text-2xl font-semibold text-txt leading-tight truncate">
              {profile()?.channel_name ?? nick()}
            </h1>
            <p class="hz-staff-kicker text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-muted mt-0.5">
              {t("widgets.connections")}
              <Show when={total()}>
                <span class="ml-1.5 tabular-nums">· {total()}</span>
              </Show>
            </p>
          </div>
        </div>
      </header>

      <AsyncBoundary
        fallback={
          <div class="hz-staff-grid grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            <For each={Array(8).fill(0)}>{() => <CardSkeleton />}</For>
          </div>
        }
      >
        <Show
          when={conns().length > 0}
          fallback={<EmptyState>{t("directory.no_connections")}</EmptyState>}
        >
          <div class="hz-staff-grid grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            <For each={conns()}>{(conn) => <ConnectionCard conn={conn} />}</For>
          </div>

          <Show when={total() > conns().length}>
            <div class="mt-8 flex flex-col items-center gap-2">
              <p class="text-xs text-muted tabular-nums">{conns().length} / {total()}</p>
              <Button variant="ghost" onClick={loadMore} disabled={loadingMore()}>
                {t("channel.load_more")}
              </Button>
            </div>
          </Show>
        </Show>
      </AsyncBoundary>
    </div>
  );
}
