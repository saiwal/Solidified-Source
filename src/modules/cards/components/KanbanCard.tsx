// A card on the kanban board: title, a short teaser and whatever the board
// doesn't already say. The column names the deck and the tab names the board,
// so neither is repeated here; the title's link is stretched over the card in
// place of a "read" row. The pinboard's roomier face is CardFace.

import { Show, For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { MdOutlineFormat_quote, MdOutlineMenu_book, MdOutlineLink,
         MdOutlineChat_bubble_outline, MdOutlineDrag_indicator } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { Post } from "@utsukta/spa-core/types/post.types";
import { bbcodeExcerpt as excerpt } from "@utsukta/spa-core/lib/bbcode";
import { cardPath } from "@/shared/lib/shareLinks";
import { parseTemplate } from "@/shared/editor/lib/cardTemplates";
import { Avatar } from "@ui/Avatar";
import { Badge } from "@ui/Badge";
import { Card } from "@ui/Card";
import { cardSource, cardTemplate, coverOf, prettyUrl } from "../lib/cardFace";

// Freeform is the ordinary card, so it carries no marker.
const KIND_ICON: Record<string, () => JSX.Element> = {
  quote:      () => <MdOutlineFormat_quote size={15} />,
  definition: () => <MdOutlineMenu_book size={15} />,
  link:       () => <MdOutlineLink size={15} />,
};

export default function KanbanCard(props: {
  card: Post;
  nick: string;
  /** The board shown: its category is on every card, so it isn't printed. */
  board: string;
  /** Starts a drag; absent = this viewer can't move the card. */
  onGrip?: (e: PointerEvent) => void;
}) {
  const { t } = useI18n();
  const source = () => cardSource(props.card);
  const template = () => cardTemplate(props.card, source());

  /** Heading and teaser per template; an untitled card is headed by its text. */
  const text = (): { title: string; teaser: string } => {
    const f = parseTemplate(source());
    const own = props.card.title?.trim() ?? "";
    switch (template()) {
      case "quote":
        return {
          title: excerpt(f.quoteText || source(), 200),
          teaser: f.quoteAttribution ? `— ${excerpt(f.quoteAttribution)}` : "",
        };
      case "definition":
        return { title: excerpt(f.defTerm ?? "") || own, teaser: excerpt(f.defBody || source()) };
      case "link":
        return { title: own || excerpt(f.linkTitle ?? ""), teaser: excerpt(f.linkNote ?? "") };
      default: {
        const body = excerpt(props.card.summary?.trim() || source());
        return own ? { title: own, teaser: body } : { title: body, teaser: "" };
      }
    }
  };
  /** Dropped when it only says the title again. */
  const teaser = () => {
    const { title, teaser } = text();
    return title.toLowerCase().startsWith(teaser.toLowerCase()) ? "" : teaser;
  };
  const linkUrl = () => (template() === "link" ? parseTemplate(source()).linkUrl ?? "" : "");
  const cover = () => coverOf(source());
  const terms = () =>
    [
      ...(props.card.categories ?? []).filter((c) => c !== props.board),
      ...(props.card.tags ?? []).map((x) => `#${x}`),
    ].slice(0, 3);
  const comments = () => props.card.commentCount ?? 0;
  /** A contributor's card shows whose it is; the channel's own don't. */
  const byContributor = () =>
    !!props.card.authorAddress && props.card.authorAddress !== `${props.nick}@${window.location.hostname}`;

  return (
    // hz-catcard*: the same overlay-theme hooks as CardFace.
    <Card
      class="hz-catcard relative overflow-hidden transition-colors hover:border-rim-strong"
      data-template={template()}
    >
      <Show when={cover()}>
        <img src={cover()} alt="" loading="lazy" draggable={false} class="hz-catcard-cover w-full h-24 object-cover" />
      </Show>

      <div class="hz-catcard-inner p-3 flex flex-col gap-1.5">
        <div class="flex items-start gap-1.5">
          <Show when={KIND_ICON[template()]}>
            {(icon) => <span class="hz-catcard-kind shrink-0 mt-0.5 text-muted" aria-hidden="true">{icon()()}</span>}
          </Show>
          <h4 class="hz-catcard-title flex-1 min-w-0 text-sm font-semibold leading-snug text-txt">
            <a
              href={cardPath(props.nick, props.card)}
              draggable={false}
              class="line-clamp-3 wrap-anywhere hover:text-accent-txt after:absolute after:inset-0 after:content-['']"
            >
              {text().title || t("cards.untitled")}
            </a>
          </h4>
          <Show when={props.onGrip}>
            <button
              type="button"
              aria-label={t("cards.kanban_drag")}
              title={t("cards.kanban_drag")}
              onPointerDown={(e) => props.onGrip?.(e)}
              class="hz-catcard-grip relative z-10 shrink-0 -mt-1 -mr-1.5 p-1 rounded-lg text-muted
                     pointer-fine:opacity-40 group-hover/card:opacity-100 focus-visible:opacity-100
                     hover:text-txt hover:bg-elevated cursor-grab active:cursor-grabbing
                     touch-none transition"
            >
              <MdOutlineDrag_indicator size={16} />
            </button>
          </Show>
        </div>

        <Show when={linkUrl()}>
          <a
            href={linkUrl()}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            class="hz-catcard-url relative z-10 self-start max-w-full truncate text-xs text-accent-txt hover:underline"
          >
            {prettyUrl(linkUrl())}
          </a>
        </Show>

        <Show when={teaser()}>
          <p class="hz-catcard-text text-xs leading-relaxed text-muted line-clamp-2 wrap-anywhere">{teaser()}</p>
        </Show>

        <Show when={terms().length > 0 || comments() > 0 || byContributor()}>
          <div class="flex items-center gap-2 pt-0.5">
            <div class="hz-catcard-terms flex flex-wrap gap-1 min-w-0">
              <For each={terms()}>{(term) => <Badge size="sm" class="max-w-full truncate">{term}</Badge>}</For>
            </div>
            <div class="ml-auto flex shrink-0 items-center gap-2 text-xs text-muted">
              <Show when={comments() > 0}>
                <span class="flex items-center gap-1" title={t("cards.comments")}>
                  <MdOutlineChat_bubble_outline size={13} aria-hidden="true" />
                  <span class="sr-only">{t("cards.comments")}</span>
                  {comments()}
                </span>
              </Show>
              <Show when={byContributor()}>
                <Avatar
                  src={props.card.authorAvatar}
                  name={props.card.authorName}
                  alt={props.card.authorName}
                  title={props.card.authorName}
                  size={5}
                />
              </Show>
            </div>
          </div>
        </Show>
      </div>
    </Card>
  );
}
