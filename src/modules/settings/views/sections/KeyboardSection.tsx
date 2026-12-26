// Settings → Keyboard: turn the single-key shortcuts off, and pick your own
// key — or two in a row, "g x" — (or none) per action. Saved to pconfig
// spa/keymap as the differences from keymap.json; lib/shortcuts.ts lays
// them over the defaults, and the TUI applies the same keys. What a key may
// be and when two collide is lib/keymap-rules.ts, the rules check:keymap
// applies to the defaults.
import { For, Show, createSignal } from "solid-js";
import {
  MdOutlineKeyboard, MdOutlinePublic, MdOutlineHeadphones, MdOutlineEvent, MdOutlineChat, MdOutlineList,
  MdOutlineTab, MdOutlineMenu_book, MdOutlineFeed, MdOutlineCheck_box, MdOutlineEdit, MdOutlineNotifications,
  MdOutlinePeople, MdOutlineGavel, MdOutlineSwitch_account, MdOutlineMovie, MdOutlineInbox,
} from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { toast } from "@utsukta/spa-core/store/toast";
import {
  BINDINGS, SCOPES, eventKey, keyLabel, keymapPrefs, saveKeymapPrefs, switchable,
  type Binding, type KeymapPrefs,
} from "@utsukta/spa-core/lib/shortcuts";
import { clash, userChordOk, userKeyOk } from "@utsukta/spa-core/lib/keymap-rules";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import { Button } from "@ui/Button";
import { cardClass } from "@ui/Card";
import { Toggle } from "@ui/Toggle";
import SubPageContent from "@/shared/views/SubPageContent";
import { Group } from "../../store/FormHelpers";

const ICONS: Record<string, typeof MdOutlinePublic> = {
  global: MdOutlinePublic, list: MdOutlineList, tabs: MdOutlineTab, reader: MdOutlineMenu_book,
  post: MdOutlineFeed, items: MdOutlineCheck_box, composer: MdOutlineEdit, player: MdOutlineHeadphones,
  calendar: MdOutlineEvent, messenger: MdOutlineChat, notifications: MdOutlineNotifications,
  connections: MdOutlinePeople, inbox: MdOutlineInbox, moderate: MdOutlineGavel, manage: MdOutlineSwitch_account, jellyfin: MdOutlineMovie,
};
const GROUPS = [...new Set(BINDINGS.map((b) => b.scope))];
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"]);
// A second key within this long makes a two-key shortcut.
const SEQ_MS = 900;
// A digit range ("1-9") can't come from one key press: off or default only.
const fixed = (b: Binding) => /\d-\d/.test(b.key);
// A chord (mod+k, mod+enter) may only become another chord: a plain key
// would fire while typing in the composer it sends from.
const chord = (b: Binding) => /(^|\+)(mod|alt)\+/.test(b.key);
const labelKey = (action: string) => `settings.key_${action.replace(/\./g, "_")}`;
// Compare on keys alone: the user's key replaces the binding's in both clients.
const plain = (b: Binding, key: string) => ({ action: b.action, scope: b.scope, key, shadows: b.shadows });

export default function KeyboardSection() {
  const { t } = useI18n();
  // Keys built from action ids / scopes; check:keymap guarantees they exist.
  const tk = (k: string) => t(k as Parameters<typeof t>[0]) as string;
  const [capturing, setCapturing] = createSignal<string | null>(null);
  // The first key of a two-key shortcut being typed.
  const [partial, setPartial] = createSignal("");
  let partialTimer: ReturnType<typeof setTimeout> | undefined;
  const [error, setError] = createSignal<{ action: string; msg: string } | null>(null);

  const keyOf = (b: Binding) => keymapPrefs().keys[b.action] ?? b.key;

  const save = async (next: KeymapPrefs) => {
    if (!(await saveKeymapPrefs(next))) toast.error(t("settings.keys_save_failed"));
  };

  const setKey = (b: Binding, key: string) => {
    const p = keymapPrefs();
    const keys = { ...p.keys };
    if (key === b.key) delete keys[b.action];
    else keys[b.action] = key;
    setError(null);
    void save({ ...p, keys });
  };

  const stopCapture = () => {
    clearTimeout(partialTimer);
    setPartial("");
    setCapturing(null);
  };

  const commit = (b: Binding, key: string) => {
    stopCapture();
    if (!(chord(b) ? userChordOk(key) : userKeyOk(key))) {
      setError({ action: b.action, msg: t("settings.keys_err_reserved", { key: keyLabel(key) }) });
      return;
    }
    const other = BINDINGS.find((o) => keyOf(o) && clash(plain(o, keyOf(o)), plain(b, key), SCOPES));
    if (other) {
      setError({ action: b.action, msg: t("settings.keys_err_clash", { key: keyLabel(key), action: tk(labelKey(other.action)) }) });
      return;
    }
    setKey(b, key);
  };

  // The row's own button takes the next key press — and a second one within
  // SEQ_MS, for a "g x" pair: escape (or leaving it) cancels, a refused key
  // leaves an error under the row. preventDefault also keeps the app's
  // shortcut listener from acting on it.
  const capture = (b: Binding) => (e: KeyboardEvent) => {
    if (capturing() !== b.action || MODIFIER_KEYS.has(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") return stopCapture();
    const key = eventKey(e);
    if (chord(b)) return commit(b, key);
    const first = partial();
    if (first) return commit(b, `${first} ${key}`);
    setPartial(key);
    partialTimer = setTimeout(() => commit(b, key), SEQ_MS);
  };

  return (
    <SubPageContent title={t("settings.title_keyboard")} description={t("settings.desc_keyboard")} panel={false}>
      <div class="space-y-4">
        <section class={`${cardClass()} px-4 py-1.5`} ref={helpable(() => "settings.keyboard")}>
          <Toggle
            name="keys_enabled"
            label={t("settings.keys_enabled") as string}
            hint={t("settings.keys_enabled_hint") as string}
            checked={keymapPrefs().enabled}
            onChange={(v) => save({ ...keymapPrefs(), enabled: v })}
          />
          <p class="pb-2 text-xs text-muted">{t("settings.keys_seq_hint")}</p>
          <Show when={Object.keys(keymapPrefs().keys).length}>
            <div class="py-2">
              <Button variant="ghost" size="sm" onClick={() => void save({ ...keymapPrefs(), keys: {} })}>
                {t("settings.keys_reset_all")}
              </Button>
            </div>
          </Show>
        </section>

        <For each={GROUPS}>
          {(scope) => {
            const Icon = ICONS[scope] ?? MdOutlineKeyboard;
            return (
              <Group icon={<Icon size={18} />} title={tk(`settings.keys_scope_${scope}`)} desc="">
                <ul class="divide-y divide-rim">
                  <For each={BINDINGS.filter((b) => b.scope === scope)}>
                    {(b) => {
                      const key = () => keyOf(b);
                      const off = () => !key() || (!keymapPrefs().enabled && switchable({ ...b, key: key() }));
                      return (
                        <li class="py-2">
                          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                            <span class="min-w-40 flex-1 text-sm text-txt">{tk(labelKey(b.action))}</span>
                            <div class="flex flex-wrap items-center gap-1">
                              <kbd
                                class={["mr-2 rounded border border-rim bg-elevated px-1.5 py-0.5 font-mono text-xs", { "text-muted": off(), "line-through": off() && !!key() }]}
                              >
                                {key() ? keyLabel(key()) : t("settings.keys_off")}
                              </kbd>
                              <Show when={!fixed(b)}>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-pressed={capturing() === b.action}
                                  onClick={() => { setError(null); if (capturing() === b.action) stopCapture(); else setCapturing(b.action); }}
                                  onKeyDown={capture(b)}
                                  onBlur={() => { if (capturing() === b.action && !partial()) stopCapture(); }}
                                >
                                  {capturing() !== b.action ? t("settings.keys_change") : partial() ? `${keyLabel(partial())} …` : t("settings.keys_press")}
                                </Button>
                              </Show>
                              <Show when={key()}>
                                <Button variant="ghost" size="sm" onClick={() => setKey(b, "")}>
                                  {t("settings.keys_disable")}
                                </Button>
                              </Show>
                              <Show when={key() !== b.key}>
                                <Button variant="ghost" size="sm" onClick={() => setKey(b, b.key)}>
                                  {t("settings.keys_reset")}
                                </Button>
                              </Show>
                            </div>
                          </div>
                          <Show when={error()?.action === b.action}>
                            <p class="mt-1 text-xs text-danger-txt" role="alert">{error()!.msg}</p>
                          </Show>
                        </li>
                      );
                    }}
                  </For>
                </ul>
              </Group>
            );
          }}
        </For>
      </div>
    </SubPageContent>
  );
}
