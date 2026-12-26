import { createSignal, onCleanup } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { HOUR_H } from "@/modules/calendar/views/calUtils";

/** The base's line at the current time, with the time in a block at its start. */
export default function NowLine() {
  const { locale } = useI18n();
  const [now, setNow] = createSignal(new Date());
  const timer = setInterval(() => setNow(new Date()), 60_000);
  onCleanup(() => clearInterval(timer));
  return (
    <div
      class="hz-nowline absolute left-0 right-0 z-10 pointer-events-none"
      style={{ top: `${(now().getHours() + now().getMinutes() / 60) * HOUR_H}px` }}
      aria-hidden="true"
    >
      <span>{now().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", hour12: false })}</span>
    </div>
  );
}
