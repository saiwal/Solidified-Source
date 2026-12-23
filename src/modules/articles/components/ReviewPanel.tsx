// The review of a contributor's article (Api/ArticleReview.php), shown on the
// article page to its author and the reviewers: where it stands, the log of
// decisions and general comments, the threads on words of the text, and what
// this viewer may do next. Reviewers comment or ask for changes, only the
// owner approves or declines (the note box doubles as the reason); the author comments and, once
// changes were asked or it was declined, resubmits. A thread starts from a text selection
// (ArticleView passes it in as `draft`); its words are highlighted in the
// text, and selecting either side brings the other into view.
import { For, Show, createMemo, createSignal } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import type { ArticleReviewInfo, ArticleReviewAction } from "@utsukta/spa-core/types/post.types";
import { cardClass } from "@ui/Card";
import { Banner } from "@ui/Banner";
import { Badge } from "@ui/Badge";
import { Button } from "@ui/Button";
import { Collapsible } from "@ui/Collapsible";
import { Field, Textarea } from "@ui/Field";
import { RemovableChip } from "@ui/Chip";
import { MdFillKeyboard_arrow_down } from "solid-icons/md";
import { reviewArticle, type ReviewAct } from "../api";

type Entry = ArticleReviewInfo["log"][number];
export interface Thread { id: string; quote: string; entries: Entry[]; resolved: boolean }

const TONE: Partial<Record<ArticleReviewAction, "info" | "warning" | "danger" | "success">> = {
  submitted: "info", resubmitted: "info", changes: "warning", declined: "danger", approved: "success",
};

/** The log's threads on the text, in order of their first comment. */
export function reviewThreads(log: Entry[]): Thread[] {
  const by = new Map<string, Thread>();
  for (const e of log) {
    if (!e.anchor) continue;
    let th = by.get(e.anchor);
    if (!th) by.set(e.anchor, (th = { id: e.anchor, quote: e.quote ?? "", entries: [], resolved: false }));
    if (e.action === "resolved") th.resolved = true;
    else th.entries.push(e);
  }
  return [...by.values()];
}

export default function ReviewPanel(props: {
  nick: string;
  uuid: string;
  review: ArticleReviewInfo;
  onChanged: () => void;
  /** Words selected in the text to start a thread on, or null. */
  draft: { quote: string; nth: number } | null;
  onClearDraft: () => void;
  /** The thread selected here or in the text. */
  active: string | null;
  onSelect: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const [note, setNote] = createSignal("");
  const [reply, setReply] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [showResolved, setShowResolved] = createSignal(false);
  // Once published the review is history: folded, one line above the text.
  const approved = () => props.review.state === "approved";
  const [open, setOpen] = createSignal(() => !approved());

  const fmt = (at: string) =>
    new Date(at.replace(" ", "T") + "Z").toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
  const threads = createMemo(() => reviewThreads(props.review.log));
  // One chronological list: a thread sits where its first comment falls.
  const timeline = createMemo(() => {
    const byId = new Map(threads().map((th) => [th.id, th]));
    const out: (Entry | Thread)[] = [];
    for (const e of props.review.log) {
      if (!e.anchor) { out.push(e); continue; }
      const th = byId.get(e.anchor);
      if (!th) continue;
      byId.delete(e.anchor);
      if (showResolved() || !th.resolved) out.push(th);
    }
    return out;
  });
  // The decision's own note (changes asked, declined): shown in the banner.
  const decision = createMemo(() =>
    props.review.log.filter((e) => e.action !== "comment" && e.action !== "resolved").at(-1));

  async function send(a: ReviewAct, extra: { text?: string; anchor?: string; quote?: string; nth?: number } = {}) {
    if (a === "decline" && !confirm(t("articles.review_decline_confirm"))) return false;
    setBusy(true);
    try {
      await reviewArticle(props.nick, props.uuid, a, extra);
      props.onChanged();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("articles.review_failed"));
      return false;
    } finally {
      setBusy(false);
    }
  }
  // The note box: a thread on the selected words when there is one, else a general comment / decision note.
  // Asking for changes takes the selected words too.
  async function act(a: ReviewAct) {
    const text = note().trim();
    if (a === "comment" && !text) return;
    const d = a === "comment" || a === "changes" ? props.draft : null;
    if (await send(a, d ? { text, quote: d.quote, nth: d.nth } : { text })) {
      setNote("");
      if (d) props.onClearDraft();
    }
  }
  async function sendReply(id: string) {
    const text = reply().trim();
    if (text && await send("comment", { text, anchor: id })) setReply("");
  }

  const Line = (p: { e: Entry }) => (
    <li class="text-sm">
      <p class="text-muted">
        <span class="font-semibold text-txt">{p.e.by.name || t("articles.review_someone")}</span>
        {" "}{t(`articles.review_did_${p.e.action}`)}
        {" · "}<time datetime={p.e.at}>{fmt(p.e.at)}</time>
        <Show when={p.e.thread}>{" · "}{t("articles.review_via_thread")}</Show>
      </p>
      <Show when={p.e.text}>
        <p class="mt-1 whitespace-pre-wrap text-txt">{p.e.text}</p>
      </Show>
    </li>
  );

  return (
    <section class={`${cardClass()} hz-article-review ${approved() ? "px-4 py-2" : "p-4"}`} aria-labelledby="hz-review-title">
      <Collapsible
        open={open()}
        onOpenChange={setOpen}
        panelClass="pt-4 pb-2 space-y-4"
        header={(trigger) => (
          <Show
            when={approved()}
            fallback={<h2 id="hz-review-title" class="text-base font-semibold text-txt">{t("articles.review_title")}</h2>}
          >
            <h2 class="text-sm font-semibold text-txt">
              <button type="button" {...trigger} class="flex w-full items-center gap-2 py-1 text-left">
                <span id="hz-review-title">{t("articles.review_title")}</span>
                <Badge tone="success" size="sm">{t("articles.review_state_approved")}</Badge>
                <MdFillKeyboard_arrow_down size={18} class={["ml-auto shrink-0 text-muted transition-transform duration-200", { "rotate-180": open() }]} />
              </button>
            </h2>
          </Show>
        )}
      >

      <Banner tone={TONE[props.review.state] ?? "info"} title={t(`articles.review_state_${props.review.state}`)}>
        <Show when={decision()?.quote}>
          <blockquote class="border-l-2 border-current pl-2 italic line-clamp-3">{decision()?.quote}</blockquote>
        </Show>
        <Show when={decision()?.text}>
          <p class="whitespace-pre-wrap">{decision()?.text}</p>
        </Show>
      </Banner>

      <Show when={threads().some((th) => th.resolved)}>
        <button type="button" class="text-xs text-accent-txt hover:underline" onClick={() => setShowResolved((v) => !v)}>
          {showResolved() ? t("articles.review_hide_resolved") : t("articles.review_show_resolved")}
        </button>
      </Show>
      <ol class="space-y-3">
        <For each={timeline()}>
          {(it) => {
            if (!("entries" in it)) return <Line e={it} />;
            const th = it;
            return (
              <li
                id={`hz-thread-${th.id}`}
                class={`rounded-lg border p-3 space-y-2 ${props.active === th.id ? "border-accent" : "border-rim"} ${th.resolved ? "opacity-70" : ""}`}
              >
                <button
                  type="button"
                  class="block w-full text-left"
                  aria-pressed={props.active === th.id ? "true" : "false"}
                  onClick={() => props.onSelect(th.id)}
                >
                  <blockquote class="border-l-2 border-warning pl-2 text-sm text-muted italic line-clamp-3">{th.quote}</blockquote>
                </button>
                <ol class="space-y-2">
                  <For each={th.entries}>{(e) => <Line e={e} />}</For>
                </ol>
                <Show when={th.resolved}>
                  <p class="text-xs text-muted">{t("articles.review_resolved")}</p>
                </Show>
                <Show when={!th.resolved && props.review.can_comment && props.active === th.id}>
                  <Textarea
                    class="w-full"
                    rows={2}
                    aria-label={t("articles.review_reply")}
                    placeholder={t("articles.review_reply")}
                    value={reply()}
                    onInput={(e) => setReply(e.currentTarget.value)}
                  />
                  <div class="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy() || !reply().trim()} onClick={() => sendReply(th.id)}>
                      {t("articles.review_reply")}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy()} onClick={() => send("resolve", { anchor: th.id })}>
                      {t("articles.review_resolve")}
                    </Button>
                  </div>
                </Show>
              </li>
            );
          }}
        </For>
      </ol>

      {/* A declined article takes no comments, but its author may send it back in. */}
      <Show when={props.review.can_comment || props.review.can_resubmit}>
        <Show when={props.draft} fallback={
          <Show when={props.review.can_comment}>
            <p class="text-xs text-muted">{t("articles.review_select_hint")}</p>
          </Show>
        }>
          {(d) => (
            <div class="flex items-start gap-2 text-sm">
              <span class="text-muted shrink-0">{t("articles.review_on")}</span>
              <RemovableChip size="sm" class="min-w-0" removeLabel={t("articles.review_on_cancel")} onRemove={props.onClearDraft}>
                <span class="truncate">“{d().quote}”</span>
              </RemovableChip>
            </div>
          )}
        </Show>
        <Field label={t("articles.review_note")} hint={props.review.can_review ? t("articles.review_note_hint") : undefined}>
          <Textarea id="hz-review-note" class="w-full" rows={3} value={note()} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
        <div class="flex flex-wrap gap-2">
          <Show when={props.review.can_comment}>
            <Button size="sm" variant="ghost" disabled={busy() || !note().trim()} onClick={() => act("comment")}>
              {t("articles.review_comment")}
            </Button>
          </Show>
          <Show when={props.review.can_resubmit}>
            <Button size="sm" disabled={busy()} onClick={() => act("resubmit")}>{t("articles.review_resubmit")}</Button>
          </Show>
          <Show when={props.review.can_review}>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => act("changes")}>{t("articles.review_changes")}</Button>
          </Show>
          <Show when={props.review.can_decide}>
            <Button size="sm" variant="danger" disabled={busy()} onClick={() => act("decline")}>{t("articles.review_decline")}</Button>
            <Button size="sm" disabled={busy()} onClick={() => act("approve")}>{t("articles.review_approve")}</Button>
          </Show>
        </div>
      </Show>
      </Collapsible>
    </section>
  );
}
