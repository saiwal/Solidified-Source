import { For, Show } from "solid-js";
import type { NavChannel } from "@utsukta/spa-core/lib/nav-api";
import { getNavIcon } from "./NavItem";
import { doSwitchChannel } from "@/modules/manage/store";
import { Motion, Presence, slideDownPreset } from "@utsukta/spa-core/lib/motion-presets";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdOutlineCheck, MdOutlineExpand_more } from "solid-icons/md";
import { MenuItem } from "@ui/Menu";

interface ChannelSwitcherProps {
  channels: NavChannel[];
  currentNick?: string;
  open: boolean;
  onToggle: () => void;
  label: string;
  /** Fires after navigating to /new_channel or /manage — lets callers close a drawer. */
  onNavigate?: () => void;
}

/** Switches the active channel and hard-redirects, same as ManagePage.tsx. */
export async function switchToChannel(channelId: number): Promise<void> {
  const redirectTo = await doSwitchChannel(channelId);
  if (redirectTo) window.location.href = redirectTo;
}

/** The same list as menu items, for an account menu (the top bar's and the
 *  phone's): a menu can't nest the rail's accordion. */
export function ChannelMenuItems(props: { channels: NavChannel[]; currentNick?: string; iconSize: number }) {
  const { t } = useI18n();
  return (
    <>
      <For each={props.channels}>
        {(ch) => {
          const isCurrent = () => ch.nick === props.currentNick;
          return (
            <MenuItem
              icon={getNavIcon("person", props.iconSize)}
              disabled={isCurrent()}
              aria-current={isCurrent() ? "true" : undefined}
              class={isCurrent() ? "font-medium opacity-100!" : ""}
              onClick={() => void switchToChannel(ch.id)}
            >
              <span class="min-w-0 flex-1 truncate">{ch.name}</span>
              <Show when={isCurrent()}>
                <MdOutlineCheck size={14} class="shrink-0 text-accent-txt" />
              </Show>
            </MenuItem>
          );
        }}
      </For>
      <MenuItem href="/new_channel" icon={getNavIcon("register", props.iconSize)}>
        <span class="min-w-0 flex-1 truncate">{t("nav.new_channel")}</span>
      </MenuItem>
      <MenuItem href="/manage" icon={getNavIcon("manage", props.iconSize)}>
        <span class="min-w-0 flex-1 truncate">{t("nav.manage_channels")}</span>
      </MenuItem>
    </>
  );
}

// Inline-expanding "channels" nav entry — same interaction shape as the
// avatar/user-menu accordion (a boolean open state + a Show block), not the
// floating useDropdown popover used for compact widgets like ThemeToggle.
const ChannelSwitcher = (props: ChannelSwitcherProps) => {
  const { t } = useI18n();

  return (
    <div>
      <button
        type="button"
        onClick={props.onToggle}
        aria-expanded={(props.open) ? "true" : "false"}
        class={`group relative flex items-center gap-3 rounded-xl px-2.5 py-2 w-full
                text-sm text-muted transition-colors duration-150 cursor-pointer
                hover:bg-elevated hover:text-txt
                ${props.open ? "bg-elevated text-txt" : ""}`}
      >
        <span aria-hidden="true" class="shrink-0 w-5 h-5 flex items-center justify-center">
          {getNavIcon("manage", 20)}
        </span>
        <span class="min-w-0 flex-1 truncate leading-tight text-left label">{props.label}</span>
        <MdOutlineExpand_more class={`w-3.5 h-3.5 shrink-0 text-muted transition-transform duration-200 ease-out
                  ${props.open ? "rotate-180" : "rotate-0"}`} />
      </button>

      <Presence>
        <Show when={props.open}>
          <Motion.div {...slideDownPreset} class="hz-nav-channels mt-0.5 flex flex-col gap-0.5 pl-2">
            <For each={props.channels}>
              {(ch) => {
                const isCurrent = () => ch.nick === props.currentNick;
                return (
                  <button
                    type="button"
                    disabled={isCurrent()}
                    aria-current={isCurrent() ? "true" : undefined}
                    onClick={() => switchToChannel(ch.id)}
                    class={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-left
                            transition-colors truncate
                            ${
                              isCurrent()
                                ? "text-txt font-medium cursor-default"
                                : "text-muted hover:bg-elevated hover:text-txt cursor-pointer"
                            }`}
                  >
                    <span class="min-w-0 truncate flex-1 label">{ch.name}</span>
                    <Show when={isCurrent()}>
                      <MdOutlineCheck class="w-3.5 h-3.5 text-accent shrink-0" />
                    </Show>
                  </button>
                );
              }}
            </For>

            <div class="my-1 h-px bg-rim" />

            <a
              href="/new_channel"
              onClick={props.onNavigate}
              class="flex rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-elevated hover:text-txt transition-colors"
            >
              <span class="label">{t("nav.new_channel")}</span>
            </a>
            <a
              href="/manage"
              onClick={props.onNavigate}
              class="flex rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-elevated hover:text-txt transition-colors"
            >
              <span class="label">{t("nav.manage_channels")}</span>
            </a>
          </Motion.div>
        </Show>
      </Presence>
    </div>
  );
};

export default ChannelSwitcher;
