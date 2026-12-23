// Turns the content-list links in a rendered webpage into the lists themselves.
import { For, Show, createEffect, createSignal } from "solid-js";
import { Portal } from "@solidjs/web";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useContentList } from "./api";
import { listFromLink, type ListConfig } from "./config";
import { useListTitle } from "./ContentListForm";
import ContentListItems from "./ContentListItems";

/** `html`: what `root` shows, so the links are looked for again when it changes. */
export default function ContentLists(props: { nick: string; html: string; root: () => HTMLElement | undefined }) {
  const [spots, setSpots] = createSignal<{ el: HTMLElement; config: ListConfig }[]>([]);
  createEffect(() => [props.html, props.root] as const, ([, root]) => {
    const found = [...(root()?.querySelectorAll<HTMLAnchorElement>('a[href*="#hz-list&"]') ?? [])].flatMap((a) => {
      const config = listFromLink(a.getAttribute("href")!, a.textContent ?? "");
      if (!config) return [];
      const el = document.createElement("div");
      a.replaceWith(el);
      // The list has its own margins: drop the line breaks around its link.
      for (const side of ["previousSibling", "nextSibling"] as const) {
        for (let n = el[side]; n && (n.nodeName === "BR" || (n.nodeType === 3 && !n.textContent!.trim())); n = el[side]) n.remove();
      }
      const box = el.parentElement;
      if (box && box !== root() && /^(P|DIV)$/.test(box.nodeName) && box.childNodes.length === 1) box.replaceWith(el);
      return [{ el, config }];
    });
    setSpots(found);
  });
  return <For each={spots()}>{(s) => <Portal mount={s.el}><List nick={props.nick} config={s.config} /></Portal>}</For>;
}

function List(props: { nick: string; config: ListConfig }) {
  const { t } = useI18n();
  const title = useListTitle();
  const [list] = useContentList(() => props.nick, () => props.config);
  return (
    <Show when={list()?.items.length}>
      <section class="not-prose my-6" aria-label={title(props.config)}>
        <div class="flex items-baseline justify-between gap-3 mb-2">
          <h2 class="text-lg font-semibold text-txt break-words">{title(props.config)}</h2>
          <Show when={list()!.more}>
            <a href={list()!.more!} class="shrink-0 text-xs text-accent-txt hover:underline">{t("widgets.list_all")}</a>
          </Show>
        </div>
        <ContentListItems items={list()!.items} look={props.config.look} wide />
      </section>
    </Show>
  );
}
