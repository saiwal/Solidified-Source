import { useI18n } from "@utsukta/spa-core/i18n";
import { ErrorState } from "@ui/ErrorState";

/** Where a page of posts would be, when it didn't load. */
export default function LoadFailed(props: { retry: () => void }) {
  const { t } = useI18n();
  return <ErrorState message={t("ui.load_failed")} retry={props.retry} retryLabel={t("ui.retry")} />;
}
