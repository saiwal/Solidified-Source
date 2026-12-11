// src/shared/stream/components/usePollCard.ts
// A poll's voting state and results, apart from PollCard's markup so an
// overlay theme can shadow PollCard.tsx (gazette's Readers' Poll) without
// copying the vote logic.
import { createSignal } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { apiVotePoll } from "@utsukta/spa-core/lib/item-api";
import { toast } from "@utsukta/spa-core/store/toast";
import type { PollData } from "@utsukta/spa-core/types/post.types";

export interface PollCardProps {
  uuid: string;
  poll: PollData;
  onVoted?: (votes: string[]) => void;
}

export function formatEndTime(iso: string, locale: string): string {
  try {
    return new Date(iso).toLocaleString(locale, {
      month: "short", day: "numeric", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function isPollClosed(poll: PollData): boolean {
  if (poll.closed) {
    try {
      return new Date(poll.closed) < new Date();
    } catch {
      return true;
    }
  }
  if (poll.end_time) {
    try {
      return new Date(poll.end_time) < new Date();
    } catch {
      return false;
    }
  }
  return false;
}

export function usePollCard(props: PollCardProps) {
  const { t, locale } = useI18n();

  const closed   = () => isPollClosed(props.poll);
  const hasVoted = () => props.poll.viewer_votes.length > 0;

  const [selected, setSelected] = createSignal<string[]>(
    props.poll.viewer_votes.length > 0 ? [...props.poll.viewer_votes] : []
  );
  const [submitting, setSubmitting] = createSignal(false);
  const [voted, setVoted] = createSignal(hasVoted());
  const [error, setError] = createSignal<string | null>(null);

  function toggleOption(name: string) {
    if (voted() || closed()) return;
    if (props.poll.multiple) {
      setSelected(prev =>
        prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]
      );
    } else {
      setSelected([name]);
    }
  }

  async function submit() {
    const sel = selected();
    if (!sel.length || submitting()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiVotePoll(props.uuid, props.poll.multiple ? sel : sel[0]);
      setVoted(true);
      toast.success(t("post.poll_vote_submitted"));
      props.onVoted?.(sel);
    } catch (e: any) {
      setError(e?.message ?? t("post.poll_vote_failed"));
    } finally {
      setSubmitting(false);
    }
  }

  // Local vote state, not props: the poll prop isn't refetched after voting.
  const canVote = () => props.poll.can_vote && !voted() && !closed();

  const currentVotes = () =>
    voted() && !hasVoted()
      ? props.poll.options.map(o => ({
          ...o,
          votes: selected().includes(o.name) ? o.votes + 1 : o.votes,
        }))
      : props.poll.options;

  const currentTotal = () =>
    currentVotes().reduce((sum, o) => sum + o.votes, 0);

  // Results always show, as in core's format_poll().
  const votesFor = (name: string) =>
    currentVotes().find(o => o.name === name)?.votes ?? 0;
  const pctFor = (name: string) => {
    const total = currentTotal();
    return total > 0 ? Math.round((votesFor(name) / total) * 100) : 0;
  };

  return {
    t, locale, closed, selected, submitting, voted, error, canVote,
    currentTotal, votesFor, pctFor, toggleOption, submit,
  };
}
