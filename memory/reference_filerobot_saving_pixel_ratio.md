---
name: filerobot-saving-pixel-ratio
description: Filerobot's own export is capped at on-screen editor resolution regardless of savingPixelRatio — ImageEditor.tsx bypasses it for plain crops
metadata:
  type: reference
---

`src/shared/views/ImageEditor.tsx` wraps `filerobot-image-editor` (thin re-export of `react-filerobot-image-editor`, still on the 4.x line even via the "stable" `filerobot-image-editor@5.0.0` — its peerDep is `react-filerobot-image-editor@^4.7.0`, no fix available by upgrading) for all crop UIs (avatar, cover, file previews, tools).

**Root cause of blurry crops (found while chasing a "blurry cover photo" report):** `DesignLayer` (`node_modules/react-filerobot-image-editor/lib/components/Layers/DesignLayer/index.js`) renders the editing `Image` node at `Q.width/Q.height` — the image scaled to **fit the on-screen editor container** (`initialCanvasWidth/Height`, from a `ResizeObserver` on the actual DOM canvas element), never larger than 1:1. It then calls `.cache()` on that node, baking a bitmap at that on-screen size. On save, `useTransformedImgData.js` clones the stage at the source's native pixel dimensions and scales the *already-cached, on-screen-sized bitmap* up to fill it — so Filerobot's own exported canvas/blob is fundamentally capped by however big the editor window was, no matter what `savingPixelRatio` is set to. (An earlier fix here just set `savingPixelRatio` to `1` instead of the library's default `4`, which helped avoid an extra redundant upscale but did **not** fix the underlying resolution ceiling — artifacts persisted.)

**Fix (2026-08-13):** `ImageEditor.tsx`'s `onSave` now checks `designState.adjustments` — if the save is a **plain crop only** (no rotation, no flip, no filter, no finetunes, no annotations, no explicit resize dimensions), it bypasses Filerobot's canvas entirely: `cropFromSource()` loads the untouched source file fresh into a plain `<img>`, maps Filerobot's reported crop rect from "shown" (on-screen) coordinates to native pixel coordinates via `designState.shownImageDimensions`, and crops directly with a plain `<canvas>` `drawImage` at full source resolution. Falls back to Filerobot's own `imageCanvas`/`imageBase64` output only when rotate/flip/filters/annotations/explicit-resize were actually used (those effects aren't reimplemented — no safe way to bypass for them).

**How to apply:** if a future Filerobot-based crop flow looks soft, this ceiling is why — check whether the save can be classified as a plain crop and routed through `cropFromSource` (or an equivalent bypass) rather than tuning `savingPixelRatio`, which only affects the already-capped fallback path.
