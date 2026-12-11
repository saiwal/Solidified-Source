import { Show, For } from "solid-js";
import { MdOutlinePerson, MdOutlineCleaning_services, MdOutlineOpen_in_full } from "solid-icons/md";
import { getNavIcon } from "@/shared/views/NavItem";
import { animateIn } from "@utsukta/spa-core/lib/motion-presets";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import RichEditor from "@/shared/editor/core/RichEditor";
import AclPicker from "@/shared/editor/components/AclPicker";
import MentionEmojiPopups from "@/shared/editor/mention/MentionEmojiPopups";
import { Button, IconButton } from "@ui/Button";
import { WidgetShell } from "@ui/WidgetShell";
import { Avatar } from "@ui/Avatar";
import { useHqComposer, CAPS } from "./useHqComposer";

// Markup only — the logic is useHqComposer. Overlay themes shadow this file
// (themes/<slug>/src/modules/hq/widgets/HqComposer.tsx) to restyle it.
export default function HqComposerSlot() {
  const auth = useAuth();
  return (
    <Show when={!auth.loading && auth()?.isLocal}>
      <HqComposer />
    </Show>
  );
}

function HqComposer() {
  const { t, auth, viewer, MIME, body, setBody, acl, submitting, expanded, tab, setTab,
    attach, wiring, rootRef, bodyRef, expandAndFocus, handleSubmit, resetComposer, openFull, actions } = useHqComposer();

  return (
    <WidgetShell class="max-w-5xl mx-auto">
    <div class="px-(--ws-px) py-3.5 flex flex-col gap-3" ref={rootRef} data-tour="hq.composer">

      {/* Body area — two lines tall until the text outgrows them */}
      <div ref={wiring.wrapperRef} class="flex gap-2.5 items-start">
        <Show when={auth()?.nick}>
          <Show
            when={viewer()?.avatar}
            fallback={
              <div class="w-9 h-9 rounded-full bg-accent-muted text-accent flex items-center
                          justify-center shrink-0 select-none">
                <MdOutlinePerson class="w-4 h-4" />
              </div>
            }
          >
            <Avatar src={viewer()!.avatar} name={viewer()!.name} size={9} class="select-none" />
          </Show>
        </Show>

        <Show
          when={expanded()}
          fallback={
            <button
              type="button"
              data-tour="hq.composer.placeholder"
              onClick={expandAndFocus}
              // Same padding and line-height as RichEditor's surface (p-3 +
              // prose-sm's 24/14), so the placeholder doesn't jump on expand.
              class="flex-1 text-left bg-transparent text-sm leading-[1.7142857] text-muted p-3
                     focus:outline-none truncate"
            >
              {t("editor.write_placeholder")}
            </button>
          }
        >
          <div ref={(el) => { bodyRef(el); animateIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }); }} class="flex-1 min-w-0">
            <RichEditor
              body={body()}
              onInput={setBody}
              mimetype={MIME}
              capabilities={CAPS}
              tab={tab()}
              onTabChange={setTab}
              onCtrlEnter={() => { if (!wiring.mention.open()) void handleSubmit(); }}
              onPasteFiles={(files) => attach.addUploads(files)}
              onImageAlt={(src, alt) => attach.setAltByUrl(src, alt)}
              placeholder={t("editor.write_placeholder")}
              minHeight="3.5rem"
              maxHeight="480px"
              hideStats
            />
          </div>
        </Show>
      </div>

      {/* Action row — the quick-compose actions, shown only while collapsed:
          once writing, the expand button in the submit row replaces them.
          Scrolls rather than wraps: up to 8 icons overflow a 360px card, and
          wrapping left one orphan icon on a second row. */}
      <Show when={!expanded()}>
        <div class="flex items-center gap-2 overflow-x-auto snap-x">
          <For each={actions()}>
            {(action) => (
              <button
                type="button"
                data-tour={`hq.composer.${action.key}`}
                onClick={action.onClick}
                title={action.label}
                aria-label={action.label}
                class="flex h-9 w-9 shrink-0 snap-start items-center justify-center rounded-full text-accent
                       hover:bg-elevated transition-colors"
              >
                {getNavIcon(action.icon, 17)}
              </button>
            )}
          </For>
        </div>
      </Show>

      {/* ACL + submit row */}
      <Show when={expanded()}>
        <div ref={(el) => animateIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } })} class="flex items-center gap-1 flex-wrap">
          <AclPicker
            dataTour="hq.composer.acl"
            mode={acl.mode()}
            onModeChange={acl.setMode}
            allowEntries={acl.allowEntries()}
            denyEntries={acl.denyEntries()}
            onToggle={acl.toggleEntry}
            onClear={acl.clearEntries}
          />

          <IconButton
            label={t("editor.clear_composer")}
            variant="danger"
            size="sm"
            class="ml-auto"
            onClick={resetComposer}
          >
            <MdOutlineCleaning_services class="w-4 h-4" />
          </IconButton>

          <IconButton label={t("editor.open_full_composer")} size="sm" onClick={() => openFull()}>
            <MdOutlineOpen_in_full class="w-4 h-4" />
          </IconButton>

          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={submitting() || attach.uploading() || !body().trim()}
          >
            {submitting() ? t("editor.posting") : t("editor.post_btn")}
          </Button>
        </div>
      </Show>

      {/* Mention + emoji popups */}
      <MentionEmojiPopups wiring={wiring} />
    </div>
    </WidgetShell>
  );
}
