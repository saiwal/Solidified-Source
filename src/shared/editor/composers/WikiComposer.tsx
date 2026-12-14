import { createSignal, Show, untrack } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import RichEditor from "../core/RichEditor";
import { CAPABILITIES } from "../types/editor.types";
import type { MimeType, EditorTab } from "../types/editor.types";
import FormatSelect from "../components/FormatSelect";
import { createWysiwygGate } from "../core/wysiwygSafe";
import ComposerShell from "../components/ComposerShell";
import { zenMode } from "@utsukta/spa-core/store/zen";
import { SecondaryButton } from "../components/buttons";
import ComposerActionBar from "../components/ComposerActionBar";
import AttachmentBar from "../attachments/AttachmentBar";
import { createAttachmentStore } from "../attachments/useAttachments";
import { useAttachmentActions } from "../attachments/useAttachmentActions";
import { bbcodeToInsert, patchInsertedAlt, patchInsertedPoster, appendInsert } from "../attachments/insertHelpers";
import { Input } from "@ui/Field";
import { useCoEdit } from "@utsukta/spa-core/lib/coedit";

// Core's wiki addon offers no HTML option (Mod_Wiki.php:221).
const WIKI_FORMATS = ["text/bbcode", "text/markdown", "text/plain"] as const;

interface Props {
  /** Channel that owns the wiki — uploads land in its cloud files. */
  nick: string;
  /** Stable per-page key so an in-progress upload survives a remount. */
  scope: string;
  initialBody: string;
  initialCommitMsg?: string;
  mimeType: string;
  /** A saved page's live doc (`doc:wiki:…`, lib/coedit.ts): co-edit it where the hub offers that. */
  docTopic?: string | null;
  /** Offer a per-page format picker — on any page of a wiki whose type is not
   *  locked. Core only offers it on the create-page form
   *  (Widget/Wiki_pages.php:68); the SPA also allows it when editing, which
   *  needs Wiki.php to write the mimetype onto the saved revision itself. */
  allowFormatChange?: boolean;
  saving: boolean;
  onSave: (body: string, commitMsg: string, mimeType: string) => void;
  onCancel: () => void;
  onSaveDraft?: (body: string, commitMsg: string) => void;
}

export default function WikiComposer(props: Props) {
  const { t } = useI18n();
  const caps = CAPABILITIES.wiki;

  const [body, setBody] = createSignal(untrack(() => props.initialBody));
  const [commitMsg, setCommitMsg] = createSignal(untrack(() => props.initialCommitMsg ?? ""));

  // Seeded from the wiki's format; only movable while allowFormatChange is on.
  const [mimeOverride, setMimeOverride] = createSignal<string | null>(null);
  const mime = () => (mimeOverride() ?? props.mimeType ?? "text/bbcode") as MimeType;

  // Strict: core git-versions every page, so even a bbcode page opens in the
  // visual editor only when it comes back byte-identical — otherwise merely
  // opening the editor would land as a rewrite in the page history.
  const wysiwygGate = createWysiwygGate(body, mime, caps.nonBbcodeWysiwyg, true);
  const [tab, setTab] = createSignal<EditorTab>(wysiwygGate.available() ? "wysiwyg" : "source");

  // A wiki page is plain stored text with no item `attach` array, so uploads
  // are only ever referenced from the body — inserted as markup for the page's
  // own format by bbcodeToInsert().
  const attach = untrack(() => createAttachmentStore(props.nick, props.scope));
  const collab = useCoEdit(() => props.docTopic ?? null);
  // Owned here so the editor toolbar and the attachment bar drive the same
  // upload/browse/camera flows (the buttons live in the toolbar now).
  const attachActions = useAttachmentActions(() => attach, () => props.nick, () => "both");

  return (
    <ComposerShell
      meta={
        <Show when={props.allowFormatChange}>
          <div class="w-fit max-w-full">
            <FormatSelect value={mime} onChange={setMimeOverride} body={body} choices={WIKI_FORMATS} chip />
          </div>
        </Show>
      }
      editor={
        <>
          <RichEditor
            attach={attachActions}
            onImageAlt={(src, alt) => attach.setAltByUrl(src, alt)}
            body={body()}
            onInput={setBody}
            capabilities={caps}
            tab={tab()}
            onTabChange={setTab}
            mimetype={mime()}
            wysiwygGate={wysiwygGate}
            collab={collab}
            placeholder={t("editor.start_writing")}
            minHeight={zenMode() ? "0px" : "60vh"}
            fill={zenMode()}
          />
          <AttachmentBar
            store={attach}
            actions={attachActions}
            nick={props.nick}
            accept="both"
            onInsert={(bbcode) => setBody(appendInsert(body(), bbcodeToInsert(bbcode, mime())))}
            onAltChange={(att) => setBody(patchInsertedAlt(body(), att, mime()))}
            onPosterChange={(att) => setBody(patchInsertedPoster(body(), att))}
          />
        </>
      }
      panels={
        <Input
          class="w-full"
          type="text"
          placeholder={t("wiki.changes_placeholder")}
          value={commitMsg()}
          onInput={(e) => setCommitMsg(e.currentTarget.value)}
        />
      }
      actions={
        <ComposerActionBar
          menu={
            // Wiki is the one composer with no createComposerStore — its body
            // is a prop and WikiPageView owns the draft — so it has no 5s
            // autosave to replace this with. Kept deliberately.
            <Show when={props.onSaveDraft && body().trim()}>
              <SecondaryButton onClick={() => props.onSaveDraft!(body(), commitMsg())}>
                {t("editor.save_draft")}
              </SecondaryButton>
            </Show>
          }
          onCancel={props.onCancel}
          cancelLabel={t("wiki.cancel_edit")}
          submitDisabled={props.saving || !body().trim()}
          onSubmit={() => props.onSave(body(), commitMsg(), mime())}
          submitLabel={props.saving ? t("wiki.saving") : t("wiki.save")}
        />
      }
    />
  );
}
