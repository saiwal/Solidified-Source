// src/modules/cards/views/CardView.tsx
import { createMemo, Show, For, createEffect, isPending, untrack } from "solid-js";
import { useAsyncQuery } from "@utsukta/spa-core/lib/query";
import { invalidate } from "@utsukta/spa-core/lib/query-client";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useParams, useNavigate } from "@solidjs/router";
import { fetchCard, deleteCard } from "../api";
import CardBody from "../components/CardBody";
import { cardPath, shareTargetForCard } from "@/shared/lib/shareLinks";
import { openShare } from "@utsukta/spa-core/store/share";
import { openComposer } from "@/shared/views/modal-host";
import { usePageNick, useViewerRole } from "@utsukta/spa-core/store/site-config";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { MdOutlineStyle } from "solid-icons/md";
import ItemDiscussion from "@/shared/views/ItemDiscussion";
import AttachmentList from "@/shared/stream/components/AttachmentList";
import AuthorPopover from "@/shared/stream/components/AuthorPopover";
import { cardClass } from "@ui/Card";
import { Skeleton, SkeletonText } from "@ui/Skeleton";

// Backlink targets come back as absolute z_root() URLs; the ones on this hub
// are SPA routes, so navigate them client-side instead of reloading the app.
function localPath(url: string): string | null {
  return url.startsWith(window.location.origin)
    ? url.slice(window.location.origin.length)
    : null;
}

// ── main view ─────────────────────────────────────────────────────────────────

export default function CardView() {
  const params = useParams<{ nick: string; uuid: string }>();
  const pageNick = usePageNick();
  const nick = () => params.nick || pageNick();
  const role = useViewerRole();
  const auth = useAuth();
  const { t, locale } = useI18n();
  const navigate = useNavigate();

  // Solid 2 async read (see ArticleView): uuid is pinned so the leaving view's
  // key doesn't change mid-navigation, which would hold the router forever.
  const uuid = createMemo((prev?: string) => params.uuid || prev || "");
  const key = () => ["card-detail", { nick: nick(), uuid: uuid() }] as const;
  const q = useAsyncQuery(() => ({ queryKey: key(), queryFn: ({ queryKey: [, k] }) => fetchCard(k.nick, k.uuid) }));
  const data = () => q.data;
  const reload = () => invalidate(key());

  // Canonicalize the URL to the slug once the card's loaded — covers both
  // a bookmarked uuid link on a card that's since gained a slug, and a
  // slug change from editing.
  createEffect(() => ({ canonical: cardPath(nick(), data().card), here: `/cards/${nick()}/${uuid()}` }), (at) => {
    if (at.here !== at.canonical) navigate(at.canonical, { replace: true });
  });

  // ── Editing / deleting ────────────────────────────────────────────────────
  // The editor is handed to ModalHost, so it can be docked or minimized
  // while the card itself stays on screen. reload() refetches this route's
  // query: saving after the reader navigated away refreshes an unseen entry.
  type Card = ReturnType<typeof data>["card"];

  const openEditor = (card: Card) =>
    openComposer({
      kind: "card",
      scope: `card:edit:${card.uuid}`,
      title: t("cards.edit_card"),
      props: {
        // A remote contributor has no local account here.
        uid: auth()?.uid ?? 0,
        nick: nick(),
        contributor: untrack(() => role() !== "owner"),
        initial: {
          uuid:          card.uuid,
          iid:           card.iid,
          title:         card.title,
          summary:       card.summary ?? "",
          slug:          card.slug ?? "",
          // Must be passed: the composer sends `category` on save and the
          // server treats it as authoritative, so omitting it here meant
          // every edit saved "" and cleared the card's categories.
          category:      (card.categories ?? []).join(", "),
          body:          card.rawBody ?? "",
          public_policy: card.publicPolicy,
          allow_cid:     card.allowCid,
          allow_gid:     card.allowGid,
          deny_cid:      card.denyCid,
          deny_gid:      card.denyGid,
          deck:          card.deck,
          mimetype:      card.mimetype,
        },
        onSaved: () => void reload(),
      },
    });

  // Link, [card=<iid>][/card] embed token and quote-share all live in the
  // shared share popup.
  const shareCard = () => openShare(shareTargetForCard(nick(), data().card));

  const isOwner = () => role() === "owner";
  // Edit/delete: the owner any card, a write_cards contributor their own (server can_edit).
  const canEdit = (c: { canEdit?: boolean }) => isOwner() || !!c.canEdit;

  const fmtDate = (iso: string) =>
    new Date(iso.replace(" ", "T") + "Z").toLocaleDateString(locale(), { year: "numeric", month: "long", day: "numeric" });
  const terms = (c: Card) => [
    ...(c.categories ?? []).map((x) => ({ label: x, query: `cat=${encodeURIComponent(x)}` })),
    ...(c.tags ?? []).map((x) => ({ label: `#${x}`, query: `tag=${encodeURIComponent(x)}` })),
  ];

  return (
    <div class="relative max-w-3xl mx-auto py-4">
      <AsyncBoundary fallback={<CardViewSkeleton />}>
      <Show when={data()}>
        {(d) => (
          <div class={["xl:flex xl:gap-8 transition-opacity", { "opacity-60": isPending(() => data()) }]}>
            {/* ── Card ── */}
            {/* hz-card-*: hooks for overlay themes (gazette sets the page as a catalogue card). */}
            <article class={`hz-card-page ${cardClass()} min-w-0 flex-1 max-w-none xl:max-w-3xl p-4 sm:p-6 space-y-6`}>
              <a
                href={`/cards/${nick()}`}
                class="hz-card-back inline-flex items-center gap-1 text-sm text-muted hover:text-txt transition-colors"
              >
                {t("cards.all_cards")}
              </a>

              <CardBody card={d().card} />

              <Show when={(d().card.attachments?.length ?? 0) > 0}>
                <AttachmentList attachments={d().card.attachments!} />
              </Show>

              {/* Who, when, and where it's filed */}
              <footer class="hz-card-meta space-y-1.5 text-sm text-muted">
                <p class="hz-card-byline flex flex-wrap items-center gap-x-2">
                  <AuthorPopover
                    inline
                    name={d().card.authorName}
                    avatar={d().card.authorAvatar}
                    url={d().card.authorUrl}
                    hash={d().card.authorHash}
                    address={d().card.authorAddress}
                    network={d().card.authorNetwork}
                  >
                    <a href={d().card.authorUrl} class="text-txt hover:underline underline-offset-2">{d().card.authorName}</a>
                  </AuthorPopover>
                  <span aria-hidden="true">·</span>
                  <time class="tabular-nums" datetime={d().card.created}>{fmtDate(d().card.created)}</time>
                </p>
                <Show when={d().card.deck || terms(d().card).length > 0}>
                  <p class="hz-card-deckline flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Show when={d().card.deck}>
                      {(deck) => (
                        <a
                          href={`/cards/${nick()}/deck/${encodeURIComponent(deck().name)}`}
                          title={t("cards.view_full_deck")}
                          class="inline-flex items-center gap-1 text-accent-txt hover:underline underline-offset-2"
                        >
                          <MdOutlineStyle size={14} class="shrink-0" />
                          {deck().name}
                          <Show when={deck().order}><span class="text-muted tabular-nums">· {deck().order}</span></Show>
                        </a>
                      )}
                    </Show>
                    <For each={terms(d().card)}>
                      {(term) => (
                        <a href={`/cards/${nick()}?${term.query}`} class="hover:text-txt hover:underline underline-offset-2">{term.label}</a>
                      )}
                    </For>
                  </p>
                </Show>
              </footer>

              {/* Mentioned in — items on this channel that embed this card */}
              <Show when={(d().card.mentionedIn?.length ?? 0) > 0}>
                <section class="hz-card-mentions space-y-1.5">
                  <h2 class="text-sm font-semibold text-txt">{t("cards.mentioned_in")}</h2>
                  <ul class="space-y-1">
                    <For each={d().card.mentionedIn}>
                      {(m) => (
                        <li class="text-sm flex flex-wrap items-baseline gap-x-2">
                          <a href={localPath(m.viewUrl) ?? m.viewUrl} class="text-accent-txt hover:underline">
                            {m.title || t("cards.untitled")}
                          </a>
                          <span class="text-xs text-muted tabular-nums">{fmtDate(m.created)}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </section>
              </Show>

              {/* Reactions and comments, as on a post */}
              <ItemDiscussion
                item={d().card}
                comments={d().comments}
                onReload={reload}
                host={{
                  onShare: shareCard,
                  get onEdit() { return canEdit(d().card) ? () => openEditor(d().card) : undefined; },
                  get onDelete() {
                    return canEdit(d().card)
                      ? async () => { await deleteCard(d().card.uuid); navigate(`/cards/${nick()}`); }
                      : undefined;
                  },
                }}
              />
            </article>
          </div>
        )}
      </Show>
      </AsyncBoundary>
    </div>
  );
}

function CardViewSkeleton() {
  return (
    <div class="xl:flex xl:gap-8" aria-hidden="true">
      <div class={`hz-card-page ${cardClass()} min-w-0 flex-1 max-w-none xl:max-w-3xl p-4 sm:p-6 space-y-6`}>
        <div class="hz-card-back w-fit"><Skeleton class="h-4 w-20" /></div>
        <div class="hz-card-content space-y-4">
          <Skeleton class="h-7 w-3/4" />
          <SkeletonText lines={3} />
        </div>
        <div class="hz-card-meta space-y-2">
          <Skeleton class="h-3.5 w-48" />
          <Skeleton class="h-3.5 w-32" />
        </div>
      </div>
    </div>
  );
}
