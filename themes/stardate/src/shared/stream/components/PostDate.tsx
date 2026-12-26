import { useI18n } from "@utsukta/spa-core/i18n";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { stardate } from "../../../stardate";

/** solidified's PostDate with the post's stardate in front, on the top bar's
 * own scale, so the two can be compared. Hidden from screen readers: the date
 * after it says the same in words. */
export default function PostDate(props: { created: string; class?: string }) {
  const { locale } = useI18n();
  const at = () => new Date(props.created.replace(" ", "T") + "Z");
  return (
    <time
      class={`hz-post-date text-muted whitespace-nowrap ${props.class ?? ""}`}
      datetime={props.created.replace(" ", "T") + "Z"}
      title={at().toLocaleString(locale())}
    >
      <span class="hz-lcars-sd" aria-hidden="true">{stardate(at())}</span>
      <span class="wide:hidden">{formatPostDate(props.created, locale(), "narrow")}</span>
      <span class="hidden wide:inline">{formatPostDate(props.created, locale())}</span>
    </time>
  );
}
