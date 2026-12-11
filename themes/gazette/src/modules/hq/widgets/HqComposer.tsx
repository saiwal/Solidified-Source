// Gazette's quick composer: the letters desk. Shadows
// src/modules/hq/widgets/HqComposer.tsx (srcShadow); all behaviour comes from
// useHqComposer, so this file is markup only. An inkwell and quill stand in
// for the avatar, the prompt is an italic serif line, the other composers
// are quiet icons (labelled once there's room), and the post button sends
// to press.
// Styles: "Letters desk" in ../../../index.css.
import { Show, For } from "solid-js";
import { MdOutlineCleaning_services, MdOutlineOpen_in_full } from "solid-icons/md";
import { getNavIcon } from "@/shared/views/NavItem";
import { animateIn } from "@utsukta/spa-core/lib/motion-presets";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import RichEditor from "@/shared/editor/core/RichEditor";
import AclPicker from "@/shared/editor/components/AclPicker";
import MentionEmojiPopups from "@/shared/editor/mention/MentionEmojiPopups";
import { useHqComposer, CAPS } from "@/modules/hq/widgets/useHqComposer";
import { Button, IconButton } from "@ui/Button";
import { WidgetShell } from "@ui/WidgetShell";

const fadeIn = (el: HTMLElement) =>
  animateIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } });

export default function HqComposerSlot() {
  const auth = useAuth();
  return (
    <Show when={!auth.loading && auth()?.isLocal}>
      <HqComposer />
    </Show>
  );
}

/** Inkwell with a quill standing in it; the ink is the accent colour. */
function Inkwell() {
  return (
    <svg viewBox="0 0 48 48" class="hz-gz-inkwell w-11 h-11 shrink-0 text-muted" aria-hidden="true"
         fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <g class="hz-gz-quill">
        <path d="M44 3C34 5 27 11 24.5 21c5-2.5 10.5-7 13.5-11.5-2 .2-4 .2-5.5-.2C36 8 40 6 44 3Z"
              fill="currentColor" fill-opacity=".1" />
        <path d="M44 3 22 29" />
        <path d="M37.5 9.5l-3.5.4M33.5 14l-4 .6M30 18l-3.5.6" stroke-width="1" />
      </g>
      <path d="M17 25.5h14v4.5H17z" />
      <path d="M11 35c0-3.2 2.8-5 6-5h14c3.2 0 6 1.8 6 5v6.5c0 1.7-1.3 3-3 3H14c-1.7 0-3-1.3-3-3Z" />
      <path d="M12.6 38.5h22.8v3c0 1-.8 1.6-1.6 1.6H14.2c-.9 0-1.6-.6-1.6-1.6Z"
            fill="var(--color-accent)" stroke="none" />
      <path d="M15 34h5" stroke-width="1" stroke-opacity=".5" />
    </svg>
  );
}

/** A steel pen nib, for the send button. */
function Nib() {
  return (
    <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" aria-hidden="true" fill="none" stroke="currentColor"
         stroke-width="1.75" stroke-linejoin="round">
      <path d="M12 22 5 11l3-6h8l3 6Z" />
      <path d="M12 22v-8" />
      <circle cx="12" cy="11.5" r="1.5" />
    </svg>
  );
}

function HqComposer() {
  const { t, MIME, body, setBody, acl, submitting, expanded, tab, setTab,
    attach, wiring, rootRef, bodyRef, expandAndFocus, handleSubmit, resetComposer, openFull, actions } = useHqComposer();

  return (
    <WidgetShell class="max-w-5xl mx-auto">
    <div ref={rootRef} class="hz-gz-desk @container px-(--ws-px) py-3 flex flex-col gap-2"
         data-expanded={expanded() ? "" : undefined} data-tour="hq.composer">

      <div ref={wiring.wrapperRef} class="flex gap-3 items-start">
        <Inkwell />

        <Show
          when={expanded()}
          fallback={
            <button
              type="button"
              data-tour="hq.composer.placeholder"
              onClick={expandAndFocus}
              class="hz-gz-prompt flex-1 min-w-0 self-center text-left bg-transparent text-muted italic
                     truncate hover:text-txt focus-visible:text-txt focus:outline-none transition-colors"
            >
              {t("hq.gazette_placeholder")}
            </button>
          }
        >
          <div ref={(el) => { bodyRef(el); fadeIn(el); }} class="flex-1 min-w-0">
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
              placeholder={t("hq.gazette_placeholder")}
              minHeight="3.5rem"
              maxHeight="480px"
              hideStats
            />
          </div>
        </Show>
      </div>

      {/* The other composers. Icons only until the desk is wide enough to
          set every label on one line (@4xl container), then icon + label,
          indented under the prompt. */}
      <Show when={!expanded()}>
        <div class="flex flex-wrap items-center gap-x-1 @4xl:gap-x-5 @4xl:pl-14">
          <For each={actions()}>
            {(action) => (
              <button
                type="button"
                data-tour={`hq.composer.${action.key}`}
                onClick={action.onClick}
                title={action.label}
                aria-label={action.label}
                class="hz-gz-slug flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 text-muted
                       hover:text-accent-txt focus-visible:text-accent-txt transition-colors @4xl:min-w-0"
              >
                {getNavIcon(action.icon, 16)}
                <span class="hidden @4xl:inline" aria-hidden="true">{action.label}</span>
              </button>
            )}
          </For>
        </div>
      </Show>

      <Show when={expanded()}>
        <div ref={fadeIn} class="flex items-center gap-1 flex-wrap">
          <AclPicker
            dataTour="hq.composer.acl"
            mode={acl.mode()}
            onModeChange={acl.setMode}
            allowEntries={acl.allowEntries()}
            denyEntries={acl.denyEntries()}
            onToggle={acl.toggleEntry}
            onClear={acl.clearEntries}
          />

          <IconButton label={t("editor.clear_composer")} variant="danger" size="sm" class="ml-auto"
                      onClick={resetComposer}>
            <MdOutlineCleaning_services class="w-4 h-4" />
          </IconButton>

          <IconButton label={t("editor.open_full_composer")} size="sm" onClick={() => openFull()}>
            <MdOutlineOpen_in_full class="w-4 h-4" />
          </IconButton>

          <Button size="sm" onClick={handleSubmit}
                  disabled={submitting() || attach.uploading() || !body().trim()}>
            <span class="inline-flex items-center gap-1.5">
              <Nib />
              {submitting() ? t("editor.posting") : t("hq.gazette_send")}
            </span>
          </Button>
        </div>
      </Show>

      <MentionEmojiPopups wiring={wiring} />
    </div>
    </WidgetShell>
  );
}
