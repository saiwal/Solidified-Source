// src/shared/stream/components/PollCard.tsx
// Markup only — vote state and results are usePollCard. Overlay themes
// shadow this file to restyle a poll (gazette: the Readers' Poll).
import { For, Show } from "solid-js";
import { Button } from "@ui/Button";
import { Card } from "@ui/Card";
import { usePollCard, formatEndTime, type PollCardProps } from "./usePollCard";

export default function PollCard(props: PollCardProps) {
  const { t, locale, closed, selected, submitting, voted, error, canVote,
    currentTotal, votesFor, pctFor, toggleOption, submit } = usePollCard(props);

  return (
    <Card class="hz-poll mt-3 p-3 space-y-2 text-sm">
      <For each={props.poll.options}>
        {(option) => {
          const isSelected  = () => selected().includes(option.name);
          const isVotedFor  = () => voted() && isSelected();
          const votes       = () => votesFor(option.name);
          const pct         = () => pctFor(option.name);

          return (
            <button
              type="button"
              disabled={!canVote()}
              aria-pressed={canVote() || voted() ? (isSelected() ? "true" : "false") : undefined}
              onClick={() => toggleOption(option.name)}
              class={`hz-poll-row w-full text-left rounded-md border px-3 py-2 relative overflow-hidden transition-colors
                ${canVote()
                  ? isSelected()
                    ? "border-accent bg-accent/10"
                    : "border-rim hover:border-accent/60 hover:bg-elevated cursor-pointer"
                  : "cursor-default border-rim"}`}
            >
              <div
                class="hz-poll-bar absolute inset-y-0 left-0 bg-accent/15 transition-all duration-500"
                style={{ width: `${pct()}%` }}
              />
              <div class="relative flex items-center justify-between gap-2">
                <span class={`truncate ${isVotedFor() ? "font-semibold text-accent" : "text-txt"}`}>
                  {option.name}
                </span>
                <span class="hz-poll-pct shrink-0 text-muted text-xs tabular-nums">
                  {pct()}% · {votes()}
                </span>
              </div>
            </button>
          );
        }}
      </For>

      <div class="hz-poll-foot flex items-center justify-between gap-3 pt-1">
        <span class="text-xs text-muted">
          {currentTotal() === 1 ? t("post.poll_votes_one") : t("post.poll_votes", { count: currentTotal() })}
          <Show when={closed()}>
            <span class="ml-1">· {t("post.poll_ended")}</span>
          </Show>
          <Show when={props.poll.end_time && !closed()}>
            <span class="ml-1">· {t("post.poll_ends", { when: formatEndTime(props.poll.end_time!, locale()) })}</span>
          </Show>
        </span>

        <Show when={canVote()}>
          <Button
            size="sm"
            class="shrink-0"
            disabled={selected().length === 0 || submitting()}
            onClick={submit}
          >
            {submitting() ? t("post.poll_voting") : t("post.poll_vote")}
          </Button>
        </Show>
      </div>

      <Show when={error()}>
        <p class="text-xs text-danger-txt">{error()}</p>
      </Show>
    </Card>
  );
}
