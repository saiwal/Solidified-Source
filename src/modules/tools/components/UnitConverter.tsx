import { createSignal, For, createMemo } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { Field, Input, Select } from "@ui/Field";
import { Button } from "@ui/Button";

type Key = Parameters<ReturnType<typeof useI18n>["t"]>[0];
type Unit = {
  sym: string;
  /** Named by Intl, in the app's language. */
  unit?: string;
  /** For a unit Intl doesn't know. Neither = the symbol says it all. */
  key?: Key;
  toBase: (v: number) => number;
  fromBase: (v: number) => number;
};
type Category = { label: Key; units: Unit[] };

const CATEGORIES: Record<string, Category> = {
  length: {
    label: "tools.pw_length",
    units: [
      { sym: "mm", unit: "millimeter", toBase: (v) => v / 1000, fromBase: (v) => v * 1000 },
      { sym: "cm", unit: "centimeter", toBase: (v) => v / 100, fromBase: (v) => v * 100 },
      { sym: "m", unit: "meter",       toBase: (v) => v,         fromBase: (v) => v },
      { sym: "km", unit: "kilometer",  toBase: (v) => v * 1000,  fromBase: (v) => v / 1000 },
      { sym: "in", unit: "inch",      toBase: (v) => v * 0.0254, fromBase: (v) => v / 0.0254 },
      { sym: "ft", unit: "foot",        toBase: (v) => v * 0.3048, fromBase: (v) => v / 0.3048 },
      { sym: "mi", unit: "mile",       toBase: (v) => v * 1609.344, fromBase: (v) => v / 1609.344 },
    ],
  },
  weight: {
    label: "tools.unit_weight",
    units: [
      { sym: "mg", key: "tools.unit_milligram", toBase: (v) => v / 1e6,   fromBase: (v) => v * 1e6 },
      { sym: "g", unit: "gram",       toBase: (v) => v / 1000,  fromBase: (v) => v * 1000 },
      { sym: "kg", unit: "kilogram",  toBase: (v) => v,          fromBase: (v) => v },
      { sym: "t", key: "tools.unit_tonne", toBase: (v) => v * 1000,   fromBase: (v) => v / 1000 },
      { sym: "oz", unit: "ounce",     toBase: (v) => v * 0.028349523125, fromBase: (v) => v / 0.028349523125 },
      { sym: "lb", unit: "pound",     toBase: (v) => v * 0.45359237, fromBase: (v) => v / 0.45359237 },
    ],
  },
  temperature: {
    label: "tools.unit_temperature",
    units: [
      { sym: "°C", unit: "celsius",    toBase: (v) => v,              fromBase: (v) => v },
      { sym: "°F", unit: "fahrenheit", toBase: (v) => (v - 32) * 5/9, fromBase: (v) => v * 9/5 + 32 },
      { sym: "K", key: "tools.unit_kelvin",      toBase: (v) => v - 273.15,      fromBase: (v) => v + 273.15 },
    ],
  },
  area: {
    label: "tools.unit_area",
    units: [
      { sym: "mm²", key: "tools.unit_sq_mm",  toBase: (v) => v / 1e6, fromBase: (v) => v * 1e6 },
      { sym: "cm²", key: "tools.unit_sq_cm",  toBase: (v) => v / 1e4, fromBase: (v) => v * 1e4 },
      { sym: "m²", key: "tools.unit_sq_m",    toBase: (v) => v,        fromBase: (v) => v },
      { sym: "km²", key: "tools.unit_sq_km",  toBase: (v) => v * 1e6,  fromBase: (v) => v / 1e6 },
      { sym: "ac", unit: "acre",            toBase: (v) => v * 4046.8564224, fromBase: (v) => v / 4046.8564224 },
      { sym: "ha", unit: "hectare",    toBase: (v) => v * 10000, fromBase: (v) => v / 10000 },
      { sym: "mi²", key: "tools.unit_sq_mi",     toBase: (v) => v * 2589988.110336, fromBase: (v) => v / 2589988.110336 },
    ],
  },
  speed: {
    label: "tools.vid_speed",
    units: [
      { sym: "m/s",   toBase: (v) => v,       fromBase: (v) => v },
      { sym: "km/h",  toBase: (v) => v / 3.6, fromBase: (v) => v * 3.6 },
      { sym: "mph",   toBase: (v) => v * 0.44704, fromBase: (v) => v / 0.44704 },
      { sym: "kn", key: "tools.unit_knots", toBase: (v) => v * 0.514444, fromBase: (v) => v / 0.514444 },
    ],
  },
  data: {
    label: "tools.unit_data",
    units: [
      { sym: "b", unit: "bit",      toBase: (v) => v / 8,          fromBase: (v) => v * 8 },
      { sym: "B", unit: "byte",     toBase: (v) => v,               fromBase: (v) => v },
      { sym: "KB", unit: "kilobyte", toBase: (v) => v * 1024,       fromBase: (v) => v / 1024 },
      { sym: "MB", unit: "megabyte", toBase: (v) => v * 1048576,    fromBase: (v) => v / 1048576 },
      { sym: "GB", unit: "gigabyte", toBase: (v) => v * 1073741824, fromBase: (v) => v / 1073741824 },
      { sym: "TB", unit: "terabyte", toBase: (v) => v * 1099511627776, fromBase: (v) => v / 1099511627776 },
    ],
  },
};

const fmt = (n: number) => {
  if (!isFinite(n)) return "—";
  if (Math.abs(n) >= 1e9 || (Math.abs(n) < 0.0001 && n !== 0)) return n.toExponential(4);
  return parseFloat(n.toPrecision(8)).toString();
};

export function UnitConverter() {
  const { t, locale } = useI18n();
  const unitLabel = (u: Unit) => {
    const name = u.key ? (t(u.key) as string) : u.unit
      ? new Intl.NumberFormat(locale(), { style: "unit", unit: u.unit, unitDisplay: "long" })
          .formatToParts(2).find((p) => p.type === "unit")!.value
      : "";
    return name ? `${name[0].toLocaleUpperCase(locale())}${name.slice(1)} (${u.sym})` : u.sym;
  };
  const [category, setCategory] = createSignal<string>("length");
  const [fromIdx, setFromIdx] = createSignal(0);
  const [toIdx, setToIdx] = createSignal(1);
  const [inputVal, setInputVal] = createSignal("1");

  const units = createMemo(() => CATEGORIES[category()].units);

  const result = createMemo(() => {
    const v = parseFloat(inputVal());
    if (isNaN(v)) return "";
    const base = units()[fromIdx()].toBase(v);
    return fmt(units()[toIdx()].fromBase(base));
  });

  const swap = () => {
    const tmp = fromIdx();
    setFromIdx(toIdx());
    setToIdx(tmp);
  };

  const inputCls = "bg-surface border border-rim text-txt hover:border-rim-strong focus:outline-none rounded-xl px-4 py-3 text-sm font-mono w-full";

  return (
    <div class="flex flex-col gap-5 max-w-sm w-full mx-auto">
      {/* Category tabs */}
      <div class="flex flex-wrap gap-1.5">
        <For each={Object.entries(CATEGORIES)}>
          {([key, cat]) => (
            <Button
              variant="ghost"
              size="sm"
              pressed={category() === key}
              onClick={() => { setCategory(key); setFromIdx(0); setToIdx(1); }}
            >
              {t(cat.label)}
            </Button>
          )}
        </For>
      </div>

      {/* From */}
      <div class="flex flex-col gap-2">
        <Field label={t("tools.unit_from")}>
          <Select class="w-full" value={fromIdx()} onInput={(e) => setFromIdx(Number(e.currentTarget.value))}>
          <For each={units()}>
          {(u, i) => <option value={i()}>{unitLabel(u)}</option>}
          </For>
          </Select>
        </Field>
        <Input
          class="font-mono w-full"
          type="number"
          value={inputVal()}
          onInput={(e) => setInputVal(e.currentTarget.value)}
          placeholder="0"
        />
      </div>

      {/* Swap */}
      <button
        onClick={swap}
        class="self-center border border-rim text-muted hover:bg-elevated hover:text-txt rounded-full w-9 h-9 flex items-center justify-center text-lg transition-colors"
        title={t("tools.unit_swap")}
      >
        ⇅
      </button>

      {/* To */}
      <div class="flex flex-col gap-2">
        <Field label={t("tools.unit_to")}>
          <Select class="w-full" value={toIdx()} onInput={(e) => setToIdx(Number(e.currentTarget.value))}>
          <For each={units()}>
          {(u, i) => <option value={i()}>{unitLabel(u)}</option>}
          </For>
          </Select>
        </Field>
        <div class={`${inputCls} bg-elevated text-txt cursor-default`}>
          {result() !== "" ? result() : <span class="text-muted">—</span>}
        </div>
      </div>
    </div>
  );
}
