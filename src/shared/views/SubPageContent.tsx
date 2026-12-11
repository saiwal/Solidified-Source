import { Show, children } from "solid-js";
import type { JSX } from "@solidjs/web";
import { PageActionsLabel } from "./layout/PageActions";

interface Props {
  title: string;
  description?: string;
  /** Optional action button(s) in the header — usually a PageActions, which
   *  moves them to the mobile ⋮ menu, labelled with this title. */
  action?: JSX.Element;
  /** Use a wider content column (for data tables) instead of the default form-width column */
  wide?: boolean;
  /** Frame the content in a reading panel (default), like a webpage — never
   *  bare on the page background, where a wallpaper makes it hard to read.
   *  false for content that is already a stack of cards. */
  panel?: boolean;
  children: JSX.Element;
}

/**
 * Wrapper for sub-page content — provides consistent padding, a page title,
 * and an optional description + header action slot.
 *
 * Use inside every settings/connections sub-page:
 *
 *   <SubPageContent title="Profile" description="How others see you">
 *     ...fields...
 *   </SubPageContent>
 */
export default function SubPageContent(props: Props) {
  // Resolved once: reading props.action in both `when` and the body would
  // mount it twice, and a PageActions registers once per mount (duplicate
  // entries in the mobile floating menu).
  const action = children(() => props.action);
  return (
    <PageActionsLabel value={() => props.title}>
    <div class={`${props.wide ? "max-w-5xl" : "max-w-3xl"} mx-auto px-4 md:px-6 py-6 space-y-6`}>
      {/* Page header */}
      <div class="flex items-start justify-between gap-4">
        <div class="space-y-0.5">
          <h2 class="hz-subpage-title text-base font-semibold text-txt">{props.title}</h2>
          <Show when={props.description}>
            <p class="hz-subpage-desc text-sm text-muted">{props.description}</p>
          </Show>
        </div>
        <Show when={action()}>
          <div class="shrink-0">{action()}</div>
        </Show>
      </div>

      {/* Content — the panel's edge replaces the divider */}
      <Show
        when={props.panel !== false}
        fallback={
          <>
            <hr class="border-rim" />
            <div class="space-y-6">{props.children}</div>
          </>
        }
      >
        {props.children}
      </Show>
    </div>
    </PageActionsLabel>
  );
}
