/**
 * AclPicker.tsx
 * ACL (Access Control List) picker component shared between PostComposer and other editors.
 * Allows selecting public/connections/custom visibility for posts.
 */

import { createSignal, Show, For, type Component, createEffect } from "solid-js";
import type { JSX } from "@solidjs/web";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { Portal } from "@solidjs/web";
import { topLayer } from "@utsukta/spa-core/lib/top-layer";
import { fetchConnections } from "@/modules/network/api";
import type { AclEntry } from "@/modules/network/api";
import { useConnectionSearch } from "./useConnectionSearch";
import { useDropdown } from "@utsukta/spa-core/lib/useDropdown";
import { animateIn } from "@utsukta/spa-core/lib/motion-presets";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdFillCheck, MdFillLock, MdFillPerson, MdOutlineExpand_more, MdOutlineGroup, MdOutlinePerson, MdOutlinePublic, MdOutlineTune } from "solid-icons/md";

import { entryKey, type AclMode } from "./acl-mode";
import { Button, IconButton } from "@ui/Button";
import { RemovableChip } from "@ui/Chip";
import { SearchField } from "@ui/SearchField";
import { Badge } from "@ui/Badge";
import { Avatar } from "@ui/Avatar";
import { helpable } from "@utsukta/spa-core/lib/helpable";

// ─── Types ────────────────────────────────────────────────────────────────────

export { entryKey, aclModeToScope, aclModeFrom, aclEntryKeys, aclIsRestricted, aclPayload } from "./acl-mode";
export type { StoredAcl } from "./acl-mode";
export type { AclMode };
export type { AclEntry };

/**
 * Names/photos for contact hashes already sitting in a stored ACL, so the
 * picker's chips read as people rather than truncated hashes.
 *
 * The connections endpoint can't cover this: /acl returns only the first page
 * of contacts, and it filters abook_self, so the owner's own hash — which is
 * exactly what "Only me" stores — is never in it. Pass the result to
 * <AclPicker seedEntries>.
 */
export async function fetchAclNames(hashes: string[]): Promise<AclEntry[]> {
  if (!hashes.length) return [];
  const res = await apiFetch(
    `/spa/xchan?hashes=${encodeURIComponent(hashes.join(","))}`,
  );
  if (!res.ok) return [];
  const rows = (await res.json()).data ?? [];
  return rows.map((r: { xid: string; name: string; link: string; photo?: string }) => ({
    type: "c" as const,
    name: r.name,
    nick: r.link,
    id: r.xid,
    xid: r.xid,
    link: r.link,
    photo: r.photo,
  }));
}

export interface AclPickerProps {
  mode: AclMode;
  onModeChange: (m: AclMode) => void;
  allowEntries: Set<string>;
  denyEntries: Set<string>;
  onToggle: (entry: AclEntry, list: "allow" | "deny") => void;
  onClear: () => void;
  /** Optional pre-fetched entries — skips internal fetchConnections when provided. */
  entries?: AclEntry[];
  /**
   * Entries the caller already knows about (e.g. a DM recipient picked from
   * a profile popover) that should resolve to a name/photo in the allow/deny
   * chips even though they weren't returned by a fetch or search.
   */
  seedEntries?: AclEntry[];
  /** Show deny buttons per row (default: true). */
  showDeny?: boolean;
  /** Guided-tour anchor for the trigger button (see spa-core/lib/tours.ts). */
  dataTour?: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

const AclPicker: Component<AclPickerProps> = (props) => {
  const { t } = useI18n();

  // Privacy groups are cheap and few — pre-fetch them in full and filter
  // client-side as the user types.
  const [groupsRes] = createQueryResource(
    "acl-groups",
    () => !props.entries,
    () => fetchConnections({ type: "g", count: 100 }),
  );

  // Contacts can be huge — a small initial page so the picker isn't empty on
  // open, replaced by a debounced server search once the query is long
  // enough, so the full list is never polled.
  const contacts = useConnectionSearch("c", {
    enabled: () => !props.entries,
    initialCount: 10,
    searchCount: 50,
  });
  const query = contacts.query;
  const setQuery = contacts.setQuery;

  const searching = contacts.searching;
  const loading = () =>
    !props.entries && (groupsRes.loading || contacts.loading());

  // Accumulate every entry we've ever seen — fetched, searched, or seeded
  // by the caller — so an already-selected chip keeps its name/photo even
  // after the search box is cleared or changed to a different query.
  const [resolvedCache, setResolvedCache] = createSignal<Map<string, AclEntry>>(new Map());
  createEffect(() => [
      ...(props.entries ?? []),
      ...(props.seedEntries ?? []),
      ...(groupsRes() ?? []),
      ...contacts.initial(),
      ...contacts.results(),
    ], (incoming) => {
    if (!incoming.length) return;
    setResolvedCache((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const e of incoming) {
        const key = entryKey(e);
        if (!next.has(key)) {
          next.set(key, e);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  });

  const { open, setOpen, toggle, floatStyle, setTriggerRef, setPanelRef } =
    useDropdown({ placement: "top-start", offset: 8 });

  const filtered = (): AclEntry[] => {
    const q = query().toLowerCase().trim();
    if (props.entries) {
      if (!q) return props.entries;
      return props.entries.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.nick ?? "").toLowerCase().includes(q) ||
          (c.link ?? "").toLowerCase().includes(q),
      );
    }
    const matchesQuery = (c: AclEntry) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.nick ?? "").toLowerCase().includes(q);
    const groups = (groupsRes() ?? []).filter(matchesQuery);
    if (!searching()) {
      return [...groups, ...contacts.initial().filter(matchesQuery)];
    }
    return [...groups, ...contacts.results()];
  };

  const totalSelected = () => props.allowEntries.size + props.denyEntries.size;

  const modes: { mode: AclMode; icon: () => JSX.Element; label: () => string }[] = [
    { mode: "public",      icon: () => <MdOutlinePublic class="w-3.5 h-3.5" />, label: () => t("editor.acl_public") },
    { mode: "connections", icon: () => <MdFillLock class="w-3.5 h-3.5" />,      label: () => t("editor.acl_connections") },
    { mode: "me",          icon: () => <MdFillPerson class="w-3.5 h-3.5" />,    label: () => t("editor.acl_me") },
    { mode: "custom",      icon: () => <MdOutlineTune class="w-3.5 h-3.5" />,   label: () => `${t("editor.acl_custom")}${totalSelected() > 0 ? ` (${totalSelected()})` : ""}` },
  ];

  const current = () => modes.find((m) => m.mode === props.mode) ?? modes[0];

  return (
    <div class="shrink-0" ref={helpable(() => "composing-posts.privacy_controls")}>
      {/* Trigger — shows the active mode */}
      <Button
        variant="ghost"
        size="sm"
        class="wide:py-1"
        ref={setTriggerRef}
        data-tour={props.dataTour}
        // Who will read it, for a theme that colours the composer by it.
        data-audience={props.mode === "public" ? "public" : "restricted"}
        onClick={toggle}
        title={current().label()}
      >
        {current().icon()}
        <span class="hidden wide:inline">{current().label()}</span>
        {/* The selection count is the one thing the "custom" icon can't
            convey on its own, so it survives the mobile label collapse. */}
        <Show when={props.mode === "custom" && totalSelected() > 0}>
          <span class="tabular-nums wide:hidden">{totalSelected()}</span>
        </Show>
        <MdOutlineExpand_more class={`w-3 h-3 transition-transform ${open() ? "rotate-180" : "rotate-0"}`} />
      </Button>

      {/* Dropdown — Portal to escape the host modal's stacking context. The
          z has to clear every modal that can contain this picker (the deepest
          today is the Excalidraw save dialog at z-90), or the panel opens
          behind the modal and reads as "the dropdown doesn't open". */}
      <Show when={open()}>
        <Portal mount={topLayer()}>
          <div
            ref={(el) => {
              setPanelRef(el);
              animateIn(el, {
                initial: { opacity: 0, scale: 0.97, y: 6 },
                animate: { opacity: 1, scale: 1, y: 0 },
                transition: { duration: 0.15 },
              });
            }}
            style={floatStyle()}
            class={`z-[200] rounded-xl border border-rim bg-surface shadow-xl overflow-hidden
                    flex flex-col max-h-96 ${props.mode === "custom" ? "w-80" : "w-56"}`}
          >
          {/* Mode options */}
          <div class={"py-1 shrink-0" + (props.mode === "custom" ? " border-b border-rim" : "")}>
            <For each={modes}>
              {({ mode: m, icon, label }) => (
                <button
                  type="button"
                  onClick={() => {
                    props.onModeChange(m);
                    if (m !== "custom") setOpen(false);
                  }}
                  class={
                    "w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left transition-colors " +
                    (props.mode === m ? "text-accent bg-accent/10" : "text-txt hover:bg-elevated")
                  }
                >
                  {icon()} {label()}
                  <Show when={props.mode === m}>
                    <MdFillCheck class="w-3.5 h-3.5 ml-auto shrink-0" />
                  </Show>
                </button>
              )}
            </For>
          </div>

          <Show when={props.mode === "custom"}>
          {/* Search */}
          <div class="px-3 py-2 border-b border-rim shrink-0">
            <SearchField
              size="sm"
              class="w-full"
              value={query()}
              onInput={setQuery}
              label={t("editor.acl_search_placeholder")}
              clearLabel={t("ui.clear")}
              placeholder={t("editor.acl_search_placeholder")}
            />
          </div>

          {/* Selected chips */}
          <Show when={totalSelected() > 0}>
            <div class="flex flex-wrap gap-1 px-3 py-2 border-b border-rim shrink-0 max-h-24 overflow-y-auto">
              <For each={[...props.allowEntries]}>
                {(key) => {
                  const conn = resolvedCache().get(key);
                  const name = () => conn?.name ?? key.slice(0, 14) + "…";
                  return (
                    <RemovableChip
                      tone="success"
                      icon={<MdFillCheck class="w-3 h-3" />}
                      removeLabel={`${t("ui.remove")} ${name()}`}
                      onRemove={() => conn && props.onToggle(conn, "allow")}
                    >
                      {name()}
                    </RemovableChip>
                  );
                }}
              </For>
              <For each={[...props.denyEntries]}>
                {(key) => {
                  const conn = resolvedCache().get(key);
                  const name = () => conn?.name ?? key.slice(0, 14) + "…";
                  return (
                    <RemovableChip
                      tone="danger"
                      icon={<span class="font-bold">✕</span>}
                      removeLabel={`${t("ui.remove")} ${name()}`}
                      onRemove={() => conn && props.onToggle(conn, "deny")}
                    >
                      {name()}
                    </RemovableChip>
                  );
                }}
              </For>
              <Button variant="ghost" size="sm" onClick={props.onClear}>
                {t("editor.acl_clear_all")}
              </Button>
            </div>
          </Show>

          {/* Legend */}
          <div class="flex items-center gap-4 px-3 py-1.5 border-b border-rim shrink-0">
            <span class="text-[0.625rem] text-muted">
              {t("editor.acl_legend")}
            </span>
            <span class="flex items-center gap-1 text-[0.625rem] text-success-txt ml-auto">
              <span class="w-2 h-2 rounded-full bg-success inline-block" />{" "}
              {t("editor.acl_allowed")}
            </span>
            <span class="flex items-center gap-1 text-[0.625rem] text-danger-txt">
              <span class="w-2 h-2 rounded-full bg-danger inline-block" />{" "}
              {t("editor.acl_denied")}
            </span>
          </div>

          {/* List */}
          <ul class="overflow-y-auto flex-1 py-1">
            <Show when={loading()}>
              <li class="px-4 py-3 text-xs text-muted text-center">
                {t("editor.acl_loading")}
              </li>
            </Show>
            <For each={filtered()}>
              {(c) => {
                const key = entryKey(c);
                const isAllowed = () => props.allowEntries.has(key);
                const isDenied = () => props.denyEntries.has(key);
                return (
                  <li class="flex items-center gap-1 pr-2">
                    {/* Main row — click = toggle allow */}
                    <button
                      type="button"
                      onClick={() => props.onToggle(c, "allow")}
                      class={
                        "flex-1 flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors min-w-0 " +
                        (isAllowed()
                          ? "bg-success-muted"
                          : isDenied()
                            ? "bg-danger-muted"
                            : "hover:bg-elevated")
                      }
                    >
                      {/* Avatar */}
                      <Show
                        when={c.photo}
                        fallback={
                          <span class="w-6 h-6 rounded-full shrink-0 bg-elevated flex items-center justify-center text-muted">
                            {c.type === "g"
                              ? <MdOutlineGroup class="w-4 h-4" />
                              : <MdOutlinePerson class="w-4 h-4" />}
                          </span>
                        }
                      >
                        <Avatar src={c.photo} size={6} />
                      </Show>

                      <span class="flex flex-col min-w-0 flex-1">
                        <span class="flex items-center gap-1 min-w-0">
                          <span class="truncate text-xs font-medium text-txt">
                            {c.name}
                          </span>
                          {/* Guest tokens come back from /acl as ordinary
                              contacts; without this they're indistinguishable
                              from a real connection when setting an audience.
                              /acl leaves `net` empty for them (its atoken block
                              omits the key), so key off the guest: address that
                              atoken_xchan() always builds. */}
                          <Show when={c.nick?.startsWith("guest:")}>
                            <Badge tone="warning" size="sm" class="shrink-0">
                              {t("share.guest_access_title")}
                            </Badge>
                          </Show>
                        </span>
                        <Show when={c.link}>
                          <span class="truncate text-[0.625rem] text-muted">
                            {c.link}
                          </span>
                        </Show>
                      </span>

                      <Show when={isAllowed()}>
                        <MdFillCheck class="text-success-txt w-3.5 h-3.5 shrink-0" />
                      </Show>
                    </button>

                    {/* Deny button — hidden when showDeny=false */}
                    <Show when={props.showDeny !== false}>
                      <IconButton
                        label={t("editor.acl_deny_title")}
                        variant="danger"
                        size="sm"
                        pressed={isDenied()}
                        class={isDenied() ? "bg-danger-muted! text-danger-txt!" : ""}
                        onClick={() => props.onToggle(c, "deny")}
                      >
                        ✕
                      </IconButton>
                    </Show>
                  </li>
                );
              }}
            </For>
          </ul>
          </Show>
          </div>
        </Portal>
      </Show>
    </div>
  );
};

export default AclPicker;
