---
name: shared-editor-architecture
description: How the shared editor layer works and which apps use which composers
metadata:
  type: project
---

The editor lives in `src/shared/editor/` and is split into:
- **Core** (`core/`) — `RichEditor`, `EditorToolbar`, `BBCodeToolbar`, `EditorPreview`
- **Composers** (`composers/`) — one per app, each owns its own submit logic
- **Store** (`store/createComposerStore.ts`) — shared reactive state (body, title, summary, slug, category, mimetype, drafts)
- **Capabilities** (`types/editor.types.ts`) — `CAPABILITIES` record controls which fields/features each app shows

## Composers and their apps

| Composer | App | Submit target | Notes |
|----------|-----|---------------|-------|
| `PostComposer` | hq/network | POST `/item` (FormData) | modal, ACL picker |
| `CommentComposer` | any post | POST `/item` with parent | inline |
| `ReshareComposer` | any post | POST `/api/item/:mid/reshare` | modal |
| `ArticleComposer` | articles | POST `/item` (new) or `/api/item/:mid/edit` | full-page modal |
| `WebpageComposer` | webpages | POST `/item` with webpage=1 (new) or `/api/item/:mid/edit` | full-page route |
| `WikiComposer` | wiki | calls `savePage()` from wiki API | inline, no store |
| `NoteComposer` | notes | POST `/item` with obj_type=PersonalNote | compact inline |

## Notes module

- **App gating**: `appName: "Notes"` in `src/modules/notes/index.ts`
- **Routes**: `/notes`, `/notes/:nick`
- **PHP backend**: `src/Api/Handlers/Notes.php` — lists items where `obj_type = 'PersonalNote'`
- **Notes are identified** by `obj_type = 'PersonalNote'` (set by NoteComposer on creation)
- **Privacy**: Always posted with `public_policy = "contacts"` (connections-only, item_private=1)

## Webpages editor routes

- `/webpages/:nick/new` → `WebpageEditorView` (create)
- `/webpages/:nick/edit/:iid` → `WebpageEditorView` (edit, fetches by iid via `GET /api/webpages/:nick?iid=N`)
- PHP `Webpages.php` now supports `?iid=N` query param and returns `slug` field in formatDetail

## Wiki editor

`WikiPageView` now uses `WikiComposer` (replaces raw textarea). WikiComposer is a controlled component (no createComposerStore) — it takes `initialBody`, `mimeType`, `saving`, `onSave(body, commitMsg)`, `onCancel` as props.

**Why:** The draft/submit/store pattern doesn't fit wiki (wiki has git-style commits, not drafts).
**How to apply:** If adding a new composer that manages its own save state externally, follow the WikiComposer pattern (controlled props) rather than createComposerStore.
