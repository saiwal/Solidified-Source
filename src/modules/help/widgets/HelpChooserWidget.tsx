// src/modules/help/widgets/HelpChooserWidget.tsx
import { createSignal, Show, untrack } from "solid-js";
import { useLocation, useNavigate, useSearchParams } from "@solidjs/router";
import { MdFillSearch, MdFillClose } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Input } from "@ui/Field";
import { IconButton } from "@ui/Button";
import { Tabs } from "@ui/Tabs";
import { helpPath } from "../api";

export default function HelpChooserWidget() {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const section = () => helpPath(location.pathname).section;

  const currentQuery = () => {
    const v = searchParams.q;
    return v ? String(Array.isArray(v) ? v[0] : v) : "";
  };
  const [query, setQuery] = createSignal(untrack(currentQuery));

  const submitSearch = (e: Event) => {
    e.preventDefault();
    const q = query().trim();
    if (q) navigate(`/help/${section()}?q=${encodeURIComponent(q)}`);
  };

  const clearSearch = () => {
    setQuery("");
    navigate(`/help/${section()}`);
  };

  return (
    <div class="max-w-5xl mx-auto flex items-center gap-3 flex-wrap">
      <h1 class="hz-module-title text-lg font-semibold text-txt">{t("nav.help")}</h1>

      <Tabs
        label={t("nav.help")}
        class="mx-auto"
        value={section()}
        onChange={(id) => navigate(`/help/${id}`)}
        items={[
          { value: "user", label: t("help.section_user") },
          { value: "admin", label: t("help.section_admin") },
          { value: "dev", label: t("help.section_dev") },
        ]}
      />

      <form onSubmit={submitSearch} class="flex items-center gap-1">
        <Input
          class="w-40"
          type="search"
          value={query()}
          onInput={(e) => setQuery(e.currentTarget.value)}
          placeholder={t("help.search_placeholder")}
        />
        <IconButton label={t("help.search_placeholder")} variant="outline" type="submit">
          <MdFillSearch size={15} />
        </IconButton>
        <Show when={currentQuery()}>
          <IconButton label={t("ui.cancel_btn")} size="sm" onClick={clearSearch}>
            <MdFillClose size={15} />
          </IconButton>
        </Show>
      </form>
    </div>
  );
}
