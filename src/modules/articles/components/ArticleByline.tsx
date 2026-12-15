// An article's authors as a paper lists them: the owner first, then everyone
// who saved a version (Articles::formatExtras `authors`), joined by the
// locale's own "A, B and C". Names only — no avatars.
import { For, createSignal } from "solid-js";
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
    </span>
  );
}
