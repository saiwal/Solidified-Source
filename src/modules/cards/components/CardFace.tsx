// One card, laid out for what it holds. The template a card was authored with
// (iconfig cat 'card', k 'template') decides the body: a quote reads as a
// pull-quote, a link as a link row, a definition as term + full text, a
// freeform card as its title or, untitled, its own text. Everything below the
// body — deck badge, terms, read-more, share — is shared.
//
// Bodies are parsed with the composer's own parseTemplate so the two can't
// drift; `template` is only a hint, so we fall back to sniffTemplate for cards
// authored before the field existed (and for federated ones that never had it).

import { Show, For } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdOutlineShare, MdOutlineFormat_quote, MdOutlineMenu_book,
         MdOutlineLink, MdOutlineNotes } from "solid-icons/md";
import type { Post } from "@utsukta/spa-core/types/post.types";
import { cardPath, shareTargetForCard } from "@/shared/lib/shareLinks";
import { openShare } from "@utsukta/spa-core/store/share";
import { parseTemplate, sniffTemplate, type CardTemplate } from "@/shared/editor/lib/cardTemplates";
import { bbcodeExcerpt as excerpt, decodeEntities } from "@utsukta/spa-core/lib/bbcode";
import { normalizeMime } from "@utsukta/spa-core/lib/mimetypes";
import { excerptOf } from "@/shared/stream/feedviews/postExcerpt";
import { IconButton } from "@ui/Button";
import { Card } from "@ui/Card";
import { Badge } from "@ui/Badge";

const TEMPLATE_ICON: Record<string, (s: number) => ReturnType<typeof MdOutlineNotes>> = {
  quote:      (s) => <MdOutlineFormat_quote size={s} />,
  definition: (s) => <MdOutlineMenu_book size={s} />,
  link:       (s) => <MdOutlineLink size={s} />,
  freeform:   (s) => <MdOutlineNotes size={s} />,
};

/** First [img]/[zmg] URL in a bbcode body, if any. */
function coverOf(body: string): string {
  return body.match(/\[z?img[^\]]*\](.*?)\[\/z?img\]/i)?.[1]?.trim() ?? "";
}

/** host + a shortened path, e.g. example.com/a/long/pa… — URL() so a malformed
 *  href degrades to the raw string rather than throwing. */
function prettyUrl(url: string, max = 42): string {
  let s = url;
  try {
    const u = new URL(url);
    s = u.host.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname) + u.search;
  } catch { /* not a parseable URL — show it as typed */ }
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export default function CardFace(props: { card: Post; nick: string }) {
  const { t } = useI18n();

  // Stored bbcode is entity-encoded. Other formats have no bbcode to parse, so
  // they tease the text of the rendered body.
  const raw = () =>
    normalizeMime(props.card.mimetype) === "text/bbcode"
      ? decodeEntities(props.card.rawBody ?? props.card.body ?? "")
      : excerptOf(props.card, 600);
  const template = (): CardTemplate =>
    (props.card.template as CardTemplate) || sniffTemplate(raw()) || "freeform";
  const fields = () => parseTemplate(raw());
  const cover = () => coverOf(raw());
  const deck = () => props.card.deck;
  const title = () => props.card.title?.trim() ?? "";
  const terms = () =>
    [...(props.card.categories ?? []), ...(props.card.tags ?? []).map((x) => `#${x}`)].slice(0, 4);

  return (
    // hz-catcard*: hooks for overlay themes (gazette's library catalogue card).
    <Card raised class="hz-catcard overflow-hidden flex flex-col" data-template={template()}>
      {/* Cover, when the body carries one (link thumbnails, freeform photos) */}
      <Show when={cover()}>
        <img src={cover()} alt="" loading="lazy" class="hz-catcard-cover w-full h-36 object-cover" />
      </Show>

      <div class="hz-catcard-inner p-4 flex flex-col gap-2 flex-1">
        {/* ── Kind marker + deck ── */}
        <div class="hz-catcard-head flex items-center gap-2 text-muted">
          <span class="hz-catcard-kind shrink-0">{(TEMPLATE_ICON[template()] ?? TEMPLATE_ICON.freeform)(15)}</span>
          <Show when={deck()}>
            <Badge tone="accent" size="sm" class="hz-catcard-deck">
              {deck()!.name}
              <Show when={deck()!.order != null}> · {deck()!.order}</Show>
            </Badge>
          </Show>
        </div>

        {/* ── Body, per template ── */}
        <Show when={template() === "quote"}>
          <div class="hz-catcard-quote relative">
            <span class="hz-catcard-qmark absolute -top-3 -left-1 text-5xl leading-none text-accent/20 select-none">“</span>
            <p class="hz-catcard-quote-text relative text-sm text-txt italic leading-relaxed pl-4">
              {excerpt(fields().quoteText || raw(), 320)}
            </p>
          </div>
          {/* Only a real attribution — the channel is not the quote's author. */}
          <Show when={fields().quoteAttribution}>
            <p class="hz-catcard-attr text-xs text-muted text-right">— {fields().quoteAttribution}</p>
          </Show>
        </Show>

        <Show when={template() === "definition"}>
          <h3 class="hz-catcard-term text-base font-semibold leading-snug text-txt">
            {excerpt(fields().defTerm ?? "") || title() || t("cards.untitled")}
          </h3>
          <p class="hz-catcard-def text-sm text-txt leading-relaxed whitespace-pre-line">
            {/* Line by line: excerpt() folds whitespace, a definition keeps its breaks. */}
            {fields().defBody?.split("\n").map((l) => excerpt(l, Infinity)).join("\n") || excerpt(raw(), 600)}
          </p>
        </Show>

        <Show when={template() === "link"}>
          <h3 class="hz-catcard-title text-base font-semibold leading-snug text-txt line-clamp-2">
            {title() || excerpt(fields().linkTitle ?? "") || t("cards.untitled")}
          </h3>
          <a
            href={fields().linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            class="hz-catcard-url flex items-center gap-1.5 text-xs text-accent hover:underline truncate"
          >
            <MdOutlineLink size={13} class="shrink-0" />
            <span class="truncate">{prettyUrl(fields().linkUrl ?? "")}</span>
          </a>
          <Show when={fields().linkNote}>
            <p class="hz-catcard-note text-sm text-muted leading-snug line-clamp-3">{excerpt(fields().linkNote ?? "")}</p>
          </Show>
        </Show>

        <Show when={template() === "freeform"}>
          <Show when={title()}>
            <h3 class="hz-catcard-title text-base font-semibold leading-snug text-txt line-clamp-3">{title()}</h3>
          </Show>
          {/* Untitled freeform cards are their text, so give it the full run;
              titled ones only get a teaser under the heading. */}
          <p
            class={["hz-catcard-text text-sm text-txt leading-relaxed", { "line-clamp-4 text-muted": !!title() }]}
          >
            {excerpt(props.card.summary?.trim() || raw(), title() ? 220 : 400)}
          </p>
        </Show>

        {/* ── Terms ── */}
        <Show when={terms().length > 0}>
          <div class="hz-catcard-terms flex flex-wrap gap-1">
            <For each={terms()}>
              {(term) => (
                <Badge size="sm">{term}</Badge>
              )}
            </For>
          </div>
        </Show>

        {/* ── Footer ── */}
        <div class="hz-catcard-foot mt-auto flex items-center gap-2 pt-2 border-t border-rim">
          <a
            href={cardPath(props.nick, props.card)}
            class="hz-catcard-read text-xs font-medium text-accent hover:underline"
          >
            {t("cards.read_full_card")}
          </a>
          <IconButton
            label={t("share.action")}
            size="sm"
            class="ml-auto shrink-0"
            onClick={() => openShare(shareTargetForCard(props.nick, props.card))}
          >
            <MdOutlineShare size={15} />
          </IconButton>
        </div>
      </div>
    </Card>
  );
}
