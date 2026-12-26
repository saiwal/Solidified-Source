// src/modules/help/widgets/HelpChooserWidget.tsx
import { createSignal, Show, untrack } from "solid-js";
import { useLocation, useNavigate, useSearchParams } from "@solidjs/router";
import { MdFillSearch, MdFillClose } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Input } from "@ui/Field";
import { IconButton } from "@ui/Button";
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

  const sections = [
    { id: "user", label: () => t("help.section_user") },
    { id: "admin", label: () => t("help.section_admin") },
    { id: "dev", label: () => t("help.section_dev") },
  ] as const;

  return (
    <div class="max-w-5xl mx-auto flex items-center gap-3 flex-wrap">
      <h1 class="hz-module-title text-lg font-semibold text-txt">{t("nav.help")}</h1>

      <div class="hz-section-strip flex gap-1 p-1 bg-elevated rounded-lg w-fit mx-auto">
        {sections.map((s) => (
          <a
            href={`/help/${s.id}`}
            aria-current={section() === s.id ? "true" : undefined}
            class={`hz-section-tab px-3 text-center text-xs py-1 rounded-md transition-colors font-medium
              ${
                section() === s.id
                  ? "bg-accent text-accent-fg font-semibold"
                  : "text-muted hover:text-txt"
              }`}
          >
            {s.label()}
          </a>
        ))}
      </div>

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
