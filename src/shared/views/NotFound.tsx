import { useNavigate } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Button } from "@ui/Button";
import ErrorPage from "./ErrorPage";

export default function NotFound() {
  const { t } = useI18n();
  const navigate = useNavigate();

  return (
    <ErrorPage code="404" title={t("ui.not_found_title")} text={t("ui.not_found_desc")}>
      <Button onClick={() => navigate("/hq", { replace: true })}>{t("ui.go_home")}</Button>
    </ErrorPage>
  );
}
