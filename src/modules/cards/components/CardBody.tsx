// A card's own content on its page, laid out by type — the full-size sibling of
// CardFace. Whatever the type, one rendered-HTML element holds the card's text
// (all of it, the quote, the definition or the link's note), so math, diagrams,
// players and the lightbox are wired once; the type only decides what sits
// around it. lib/cardFace.ts typedFields() falls back to freeform, so a body
// that no longer matches its type is always shown whole.
import { Show, createEffect, createMemo } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { Post } from "@utsukta/spa-core/types/post.types";
import { bbcodeExcerpt } from "@utsukta/spa-core/lib/bbcode";
import { renderBody } from "@utsukta/spa-core/lib/renderBody";
import { sanitizeHtml } from "@utsukta/spa-core/lib/sanitize";
import { oembedResolver } from "@utsukta/spa-core/lib/oembedResolver";
import { hydrateLatex } from "@utsukta/spa-core/lib/hydrateLatex";
import { hydrateMermaid } from "@utsukta/spa-core/lib/hydrateMermaid";
import { usePlyr } from "@utsukta/spa-core/lib/usePlyr";
import { useLightbox } from "@utsukta/spa-core/lib/useLightbox";
import { useEmbeds } from "@utsukta/spa-core/lib/useEmbeds";
import { MdOutlineLink } from "solid-icons/md";
import { typedFields, prettyUrl } from "../lib/cardFace";
import { TEMPLATE_ICON } from "./CardFace";

const plain = (s?: string) => bbcodeExcerpt(s ?? "", Infinity).trim();

export default function CardBody(props: { card: Post }) {
  const { t } = useI18n();
  const typed = createMemo(() => typedFields(props.card));
  const type = () => typed().template;
  const fields = () => typed().fields;
  const title = () => props.card.title?.trim() ?? "";
  // A definition is headed by its term; its title only shows when it differs.
  const term = () => plain(fields().defTerm);
  const linkTitle = () => title() || plain(fields().linkTitle) || prettyUrl(fields().linkUrl ?? "");

  const html = createMemo(() => {
    const f = fields();
    const part = type() === "quote" ? f.quoteText : type() === "definition" ? f.defBody : type() === "link" ? f.linkNote : null;
    return part == null ? props.card.body ?? "" : renderBody(part, "text/bbcode", { oembedResolver }, sanitizeHtml);
  });

  let bodyRef: HTMLDivElement | undefined;
  createEffect(html, (h) => {
    if (h && bodyRef) { hydrateLatex(bodyRef); hydrateMermaid(bodyRef); }
  });
  usePlyr(() => bodyRef, html);
  useLightbox(() => (html(), bodyRef));
  useEmbeds(() => bodyRef, html);

  return (
    // hz-card-*: hooks for overlay themes; data-template says which layout.
    <div class="hz-card-content space-y-4" data-template={type()}>
      <header class="hz-card-head space-y-2">
        <Show when={type() !== "freeform"}>
          <p class="hz-card-kind flex items-center gap-1.5 text-xs text-muted">
            {TEMPLATE_ICON[type()](15)}
            {t(`cards.template_${type()}`)}
          </p>
        </Show>

        <Show when={type() === "freeform"}>
          <h1 class={title() ? "hz-card-headline text-2xl font-bold leading-tight text-txt break-words" : "sr-only"}>
            {title() || t("cards.untitled")}
          </h1>
        </Show>
        <Show when={type() === "quote"}>
          <h1 class={title() ? "hz-card-overline text-sm font-semibold text-muted break-words" : "sr-only"}>
            {title() || t("cards.untitled")}
          </h1>
        </Show>
        <Show when={type() === "definition"}>
          <Show when={title() && title().toLowerCase() !== term().toLowerCase()}>
            <p class="hz-card-overline text-sm font-semibold text-muted break-words">{title()}</p>
          </Show>
          <h1 class="hz-card-headline text-2xl font-bold leading-tight text-txt break-words">{term()}</h1>
        </Show>
        <Show when={type() === "link"}>
          <a
            href={fields().linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="hz-card-link group flex flex-col sm:flex-row overflow-hidden rounded-xl bg-elevated/40 hover:bg-elevated/70 transition-colors"
          >
            <Show when={fields().linkImage}>
              <img src={fields().linkImage} alt="" loading="lazy" class="hz-card-thumb w-full h-44 sm:w-52 sm:h-auto sm:min-h-32 object-cover shrink-0" />
            </Show>
            <span class="flex flex-col justify-center gap-1.5 p-4 min-w-0">
              <h1 class="hz-card-headline text-xl font-bold leading-snug text-txt break-words group-hover:underline underline-offset-4 decoration-1">
                {linkTitle()}
              </h1>
              <span class="hz-card-url flex items-center gap-1.5 min-w-0 text-sm text-accent-txt">
                <MdOutlineLink size={15} class="shrink-0" />
                <span class="truncate">{prettyUrl(fields().linkUrl ?? "", 80)}</span>
              </span>
            </span>
          </a>
        </Show>

        <Show when={props.card.summary}>
          <p class="hz-card-standfirst text-base text-muted leading-relaxed max-w-prose">{props.card.summary}</p>
        </Show>
      </header>

      <div class={type() === "quote" ? "hz-card-quote relative pl-8 sm:pl-12 py-2" : undefined}>
        <Show when={type() === "quote"}>
          <span aria-hidden="true" class="hz-card-qmark absolute left-0 top-0 text-6xl sm:text-7xl leading-none text-accent-txt/40 select-none">“</span>
        </Show>
        <div
          ref={bodyRef}
          class={`hz-card-body prose dark:prose-invert ${type() === "quote" ? "hz-card-quote-text max-w-none text-xl sm:text-2xl leading-relaxed text-txt" : "max-w-prose"}`}
          // eslint-disable-next-line solid/no-innerhtml
          innerHTML={html()}
        />
        <Show when={type() === "quote" && fields().quoteAttribution}>
          <p class="hz-card-attr mt-3 text-sm text-muted">— {plain(fields().quoteAttribution)}</p>
        </Show>
      </div>
    </div>
  );
}
