import { Show } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { MdOutlineAdd } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import PageActions, { useMobileActions, usePageSearch } from "@/shared/views/layout/PageActions";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { PageSearchButton } from "@/shared/views/search/CommandPalette";
import { Button } from "@ui/Button";
import { RemovableChip } from "@ui/Chip";
import { editing } from "../store";

export default function NotepadHeaderWidget() {
  const { t, locale } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const role = useViewerRole();

  const param = (k: string) => String(searchParams[k] ?? "");
  // Every filter change also leaves the open note: on a phone it covers the
  // list the filter is about.
  const drop = (...keys: string[]) =>
    setSearchParams(Object.fromEntries([...keys, "note"].map((k) => [k, undefined])));
  const submitSearch = (query: string) =>
    setSearchParams({ search: query.trim() || undefined, note: undefined });

  // On mobile the search is the floating search button instead.
  const mobileActions = useMobileActions();
  usePageSearch(() => ({
    value: param("search"),
    placeholder: t("notepad.search_placeholder"),
    onSearch: submitSearch,
    onClear: () => submitSearch(""),
  }));

  // The archive widget filters by a day or a whole month.
  const dateLabel = () => {
    const from = new Date(`${param("dbegin")}T00:00:00`);
    const days = (new Date(`${param("dend")}T00:00:00`).getTime() - from.getTime()) / 86_400_000;
    return from.toLocaleDateString(locale(), {
      ...(days < 2 ? { day: "numeric" as const } : {}), month: "long", year: "numeric",
    });
  };
  // Notebook and Starred show as the selected tab, so they need no chip.
  const count = () => ["search", "tag", "dbegin"].filter((k) => !!param(k)).length;
  const removeLabel = (what: string) => `${t("notepad.clear_filter")}: ${what}`;

  // The floating button would sit on the composer's Save.
  const writing = () => param("note") === "new" || (!!editing() && editing() === param("note"));

  return (
    <div class="max-w-5xl mx-auto space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h1 class="hz-module-title text-xl font-bold text-txt mr-auto">{t("notepad.title")}</h1>

        <Show when={!mobileActions()}>
          <PageSearchButton label={t("notepad.search")} active={!!param("search")} />
        </Show>
        <PageActions actions={[{
          label: t("notepad.new_note"),
          icon: MdOutlineAdd,
          primary: true,
          iconOnly: true,
          show: role() === "owner" && !(mobileActions() && writing()),
          onClick: () => setSearchParams({ note: "new" }),
        }]} />
      </div>

      <Show when={count() > 0}>
        <div class="flex flex-wrap items-center gap-2">
          <Show when={param("search")}>
            <RemovableChip removeLabel={removeLabel(param("search"))} onRemove={() => drop("search")}>
              <span class="max-w-48 truncate">“{param("search")}”</span>
            </RemovableChip>
          </Show>
          <Show when={param("tag")}>
            <RemovableChip removeLabel={removeLabel(param("tag"))} onRemove={() => drop("tag")}>
              #{param("tag")}
            </RemovableChip>
          </Show>
          <Show when={param("dbegin")}>
            <RemovableChip removeLabel={removeLabel(dateLabel())} onRemove={() => drop("dbegin", "dend")}>
              {dateLabel()}
            </RemovableChip>
          </Show>
          <Show when={count() > 1}>
            <Button variant="ghost" size="sm" onClick={() => drop("search", "tag", "dbegin", "dend")}>
              {t("notepad.clear_filter")}
            </Button>
          </Show>
        </div>
      </Show>
    </div>
  );
}
