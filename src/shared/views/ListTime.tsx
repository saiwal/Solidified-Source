// When a list row happened: "4d", or the date after a week, with the full date on hover.
import { Show } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { listDate } from "@utsukta/spa-core/lib/date";

export default function ListTime(props: { when: Date; class?: string }) {
  const { locale } = useI18n();
  return (
    <Show when={!isNaN(props.when.getTime())}>
      <time class={props.class} datetime={props.when.toISOString()} title={props.when.toLocaleString(locale())}>
        {listDate(props.when, locale())}
      </time>
    </Show>
  );
}
