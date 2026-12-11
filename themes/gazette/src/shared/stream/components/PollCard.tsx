// Gazette's poll: the Readers' Poll. Shadows
// src/shared/stream/components/PollCard.tsx (srcShadow); vote state and
// results come from usePollCard, so this file is markup only. No box: a
// kicker over a double rule, each answer in serif with its share as a
// display-serif figure, and the result bar a hatched ink fill on a
// hairline. Styles: "Readers' Poll" in ../../../index.css.
import { For, Show } from "solid-js";
import { usePollCard, formatEndTime, type PollCardProps } from "@/shared/stream/components/usePollCard";
import { Button } from "@ui/Button";

export default function PollCard(props: PollCardProps) {
  const { t, locale, closed, selected, submitting, voted, error, canVote,
    currentTotal, votesFor, pctFor, toggleOption, submit } = usePollCard(props);

  return (
    <section class="hz-gz-poll mt-4">
      <div class="hz-gazette-kicker text-txt pb-1 border-b-4 border-double border-txt">
        {t("post.gazette_poll_kicker")}
      </div>

      <ul class="mt-1">
        <For each={props.poll.options}>
          {(option) => {
            const isSelected = () => selected().includes(option.name);
            const isVotedFor = () => voted() && isSelected();
            return (
              <li class="border-b border-rim">
                <button
                  type="button"
                  disabled={!canVote()}
                  aria-pressed={canVote() ? (isSelected() ? "true" : "false") : undefined}
                  onClick={() => toggleOption(option.name)}
                  class={["hz-gz-poll-opt w-full text-left py-2.5 disabled:cursor-default",
                          { "is-chosen": isSelected() || isVotedFor() }]}
                >
                  <span class="flex items-baseline gap-3">
                    <Show when={canVote()}>
                      <span class="hz-gz-poll-mark shrink-0" aria-hidden="true" />
                    </Show>
                    <span class="hz-gz-poll-name flex-1 min-w-0">{option.name}</span>
                    <span class="hz-gz-poll-pct shrink-0">{pctFor(option.name)}%</span>
                  </span>
                  <span class="hz-gz-poll-bar mt-1.5" aria-hidden="true">
                    <span style={{ width: `${pctFor(option.name)}%` }} />
                  </span>
                  <span class="sr-only">{votesFor(option.name)}</span>
                </button>
              </li>
            );
          }}
        </For>
      </ul>

      <div class="flex items-center justify-between gap-3 flex-wrap pt-2">
        <span class="hz-gz-poll-meta text-muted">
          {currentTotal() === 1 ? t("post.poll_votes_one") : t("post.poll_votes", { count: currentTotal() })}
          <Show when={closed()}>
            <span> · {t("post.poll_ended")}</span>
          </Show>
          <Show when={props.poll.end_time && !closed()}>
            <span> · {t("post.poll_ends", { when: formatEndTime(props.poll.end_time!, locale()) })}</span>
          </Show>
        </span>

        <Show when={canVote()}>
          <Button size="sm" class="shrink-0" disabled={selected().length === 0 || submitting()} onClick={submit}>
            {submitting() ? t("post.poll_voting") : t("post.poll_vote")}
          </Button>
        </Show>
      </div>

      <Show when={error()}>
        <p class="text-xs text-danger-txt mt-1">{error()}</p>
      </Show>
    </section>
  );
}
