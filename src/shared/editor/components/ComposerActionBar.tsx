/**
 * ComposerActionBar.tsx
 *
 * The composer's single bottom row, shared by all of them.
 *
 * It replaces two rows: an options row of toggles (ACL, encrypt, expire,
 * schedule, poll, location, …) and an actions row (discard, save-draft,
 * drafts, clear, submit). The toggles now live in the submit button's menu and
 * the drafts buttons are gone entirely — the composer autosaves — which leaves
 * one row: whatever the composer scopes on the left, the primary action right.
 * A composer with many options keeps the one-click ones in sight (`tools`) and
 * leaves the menu to those that need a value.
 *
 * `leading` is the ACL picker for the composers that have one. Article, card
 * and note scope through their own meta fields instead and pass nothing, so
 * the row is just the action cluster for them.
 */
import { Show, type Component } from "solid-js";
import type { JSX } from "@solidjs/web";
import { BiRegularEraser } from "solid-icons/bi";
import { MdOutlineDelete } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { IconButton, SplitSubmitButton } from "./buttons";
import { helpable } from "@utsukta/spa-core/lib/helpable";

export interface ComposerActionBarProps {
  /** Left-aligned scope control — the ACL picker where there is one. */
  leading?: JSX.Element;
  /** One-click options that stay in sight, left of the submit button. */
  tools?: JSX.Element;
  /** Option toggles, folded into the submit button's caret menu. */
  menu?: JSX.Element;
  /** Names of the options set in that menu — see SplitSubmitButton. */
  menuSet?: string;
  submitLabel: string;
  onSubmit: () => void;
  submitDisabled?: boolean;
  /** Close/cancel. Omitted for the page-hosted composers that have no modal. */
  onCancel?: () => void;
  cancelLabel?: string;
  /** Reset the composer to empty. Omitted, the X is not rendered. */
  onClear?: () => void;
}

const ComposerActionBar: Component<ComposerActionBarProps> = (props) => {
  const { t } = useI18n();

  return (
    // relative: PopoverButton's `anchorBar` panels hang off this row.
    // Three groups that wrap on their own, so a narrow bar moves the submit
    // button to a second row and never splits into a third.
    <div
      class="relative flex flex-wrap items-center justify-end gap-1 wide:gap-2 w-full"
      ref={helpable(() => "composing-posts.post_options")}
    >
      <Show when={props.leading}>
        <div class="flex items-center gap-1 wide:gap-2 min-w-0 mr-auto">{props.leading}</div>
      </Show>

      <Show when={props.tools}>
        <div class="flex items-center gap-1 wide:gap-2">{props.tools}</div>
      </Show>

      <div class="flex items-center gap-2 shrink-0">
        <Show when={props.onCancel}>
          <IconButton
            title={props.cancelLabel ?? t("editor.discard")}
            onClick={() => props.onCancel!()}
          >
            <MdOutlineDelete class="w-4 h-4" />
          </IconButton>
        </Show>

        <Show when={props.onClear}>
          <IconButton title={t("editor.clear_composer")} onClick={() => props.onClear!()} variant="danger">
            <BiRegularEraser class="w-4 h-4" />
          </IconButton>
        </Show>

        <SplitSubmitButton
          onClick={props.onSubmit}
          disabled={props.submitDisabled}
          menu={props.menu}
          menuLabel={t("editor.more_options")}
          menuSet={props.menuSet}
        >
          {props.submitLabel}
        </SplitSubmitButton>
      </div>
    </div>
  );
};

export default ComposerActionBar;
