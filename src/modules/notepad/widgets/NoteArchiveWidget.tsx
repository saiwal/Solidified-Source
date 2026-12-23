import { Show } from "solid-js";
import ArchiveWidget, { dayRange, monthRange } from "@/shared/stream/components/ArchiveWidget";
import ArchiveGridWidget from "@/shared/stream/components/ArchiveGridWidget";
import type { WidgetProps } from "@utsukta/spa-core/types/module.types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useSearchParams } from "@solidjs/router";

export default function NoteArchiveWidget(props: WidgetProps) {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeDbegin = () => String(searchParams.dbegin ?? "");
  const activeDend   = () => String(searchParams.dend   ?? "");

  const applyRange = ([dbegin, dend]: [string, string]) => {
    if (activeDbegin() === dbegin && activeDend() === dend) {
      setSearchParams({ dbegin: undefined, dend: undefined, note: undefined });
    } else {
      setSearchParams({ dbegin, dend, tag: undefined, note: undefined });
    }
  };

  const shared = () => ({
    type: "notes" as const,
    title: t("widgets.note_archive"),
    activeDbegin: activeDbegin(),
    activeDend: activeDend(),
    onMonthClick: (y: number, m: number) => applyRange(monthRange(y, m)),
    onDayClick: (y: number, m: number, d: number) => applyRange(dayRange(y, m, d)),
  });

  return (
    <Show when={props.config?.style === "calendar"} fallback={<ArchiveWidget {...shared()} />}>
      <ArchiveGridWidget {...shared()} />
    </Show>
  );
}
