// An article's authors as a paper lists them: the owner first, then everyone
// who saved a version (Articles::formatExtras `authors`), joined by the
// locale's own "A, B and C". Names only — no avatars. A contributor's article
// (author ≠ owner) names the channel it appears in after them ("in Magazine"),
// and is flagged while it awaits the owner's approval.
import { For, Show, createSignal } from "solid-js";
import { Badge } from "@ui/Badge";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { Post } from "@utsukta/spa-core/types/post.types";
import AuthorPopover from "@/shared/stream/components/AuthorPopover";

type Name = { name: string; url: string; hash: string; address: string; photo: string; network: string };
const SHOW = 4;

export function ArticleByline(props: { post: Post; class?: string }) {
  const { t, locale } = useI18n();
  // A whole privacy group can be editors: past SHOW names the rest fold into "N more".
  const [open, setOpen] = createSignal(false);
  const names = () => [
    { name: props.post.authorName, url: props.post.authorUrl, hash: props.post.authorHash ?? "",
      address: props.post.authorAddress ?? "", photo: props.post.authorAvatar ?? "", network: props.post.authorNetwork ?? "" },
    ...(props.post.authors ?? []).map((p) => ({
      name: p.name, url: p.url, hash: p.hash, address: p.address, photo: p.photo, network: p.network ?? "" })),
  ];
  // Each name becomes an element; the separators ("," / "and") stay literal text.
  const parts = () => {
    const all = names();
    const folded = !open() && all.length > SHOW + 1;
    const list: (Name | { more: number })[] = folded ? [...all.slice(0, SHOW), { more: all.length - SHOW }] : all;
    return new Intl.ListFormat(locale(), { type: "conjunction" })
      .formatToParts(list.map((_, i) => String(i)))
      .map((p) => (p.type === "element" ? list[Number(p.value)] : p.value));
  };

  // "in {{name}}" split around the name, so each locale keeps its word order.
  const inChannel = () => t("articles.in_channel", { name: "\u0000" }).split("\u0000");

  return (
    <span class={`hz-article-author ${props.class ?? ""}`}>
      <For each={parts()}>
        {(p) => typeof p === "string"
          ? <span class="text-muted font-normal">{p}</span>
          : "more" in p ? (
            <button type="button" onClick={() => setOpen(true)} class="hover:text-accent-txt underline decoration-dotted underline-offset-2">
              {t("articles.authors_more", { count: String(p.more) })}
            </button>
          ) : (
            // The stream's author card: hover on desktop, tap on touch.
            <AuthorPopover inline name={p.name} avatar={p.photo} url={p.url} hash={p.hash} address={p.address} network={p.network}>
              <a
                href={p.url}
                class="hover:text-accent-txt hover:underline underline-offset-2 decoration-1 transition-colors"
              >
                {p.name}
              </a>
            </AuthorPopover>
          )}
      </For>
      <Show when={props.post.via}>
        {(via) => (
          <span class="text-muted font-normal">
            {" "}{inChannel()[0]}
            <a href={via().url} class="text-txt hover:text-accent-txt hover:underline underline-offset-2">{via().name}</a>
            {inChannel()[1]}
          </span>
        )}
      </Show>
      <Show when={props.post.pending}>
        {" "}<Badge tone="warning" size="sm">{t("articles.pending")}</Badge>
      </Show>
      <Show when={props.post.declined}>
        {" "}<Badge tone="danger" size="sm">{t("articles.declined")}</Badge>
      </Show>
    </span>
  );
}
