import { useI18n } from "@utsukta/spa-core/i18n";
import formatPostDate from "@utsukta/spa-core/lib/date";

/** When a post or comment was written: short on narrow cards, in words on wide
 * ones. A file of its own, so a theme that dates things its own way shadows it. */
export default function PostDate(props: { created: string; class?: string }) {
  const { locale } = useI18n();
  return (
    <time
      class={`hz-post-date text-muted whitespace-nowrap ${props.class ?? ""}`}
      datetime={props.created.replace(" ", "T") + "Z"}
      title={new Date(props.created + "Z").toLocaleString(locale())}
    >
      <span class="wide:hidden">{formatPostDate(props.created, locale(), "narrow")}</span>
      <span class="hidden wide:inline">{formatPostDate(props.created, locale())}</span>
    </time>
  );
}
